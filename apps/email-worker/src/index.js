import PostalMime from 'postal-mime';
import { Pool } from 'pg';
async function toArrayBuffer(readable) {
    const reader = readable.getReader();
    const chunks = [];
    while (true) {
        const { done, value } = await reader.read();
        if (done)
            break;
        chunks.push(value);
    }
    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
    }
    return result.buffer;
}
const bodyKey = (r2Key) => r2Key.replace(/\.eml$/, '') + '/body.json';
const sanitizeFilename = (name) => (name || 'attachment').replace(/[\/\\]/g, '_').replace(/[\x00-\x1f]/g, '');
function toBytes(content) {
    if (typeof content === 'string')
        return new TextEncoder().encode(content);
    if (content instanceof ArrayBuffer)
        return new Uint8Array(content);
    return content;
}
export default {
    async email(message, env) {
        const db = new Pool({ connectionString: env.DATABASE_URL, max: 3 });
        try {
            const rawEmail = await toArrayBuffer(message.raw);
            const parser = new PostalMime();
            const mail = await parser.parse(rawEmail);
            const fromName = mail.from?.name || '';
            const fromAddress = mail.from?.address || '';
            const toName = mail.to?.[0]?.name || '';
            const toAddress = mail.to?.[0]?.address || '';
            if (!fromAddress || !toAddress)
                return;
            const domain = toAddress.toLowerCase().split('@')[1];
            if (!domain)
                return;
            const accountResult = await db.query(`SELECT ea.* FROM email_accounts ea
          WHERE ea.domain = $1 AND (ea.email = $2 OR ea.is_catch_all = TRUE)
          LIMIT 1`, [domain, toAddress.toLowerCase()]);
            if (!accountResult.rows[0])
                return;
            const account = accountResult.rows[0];
            const inboxFolder = await db.query("SELECT id FROM folders WHERE account_id = $1 AND name = 'Inbox' LIMIT 1", [account.id]);
            if (!inboxFolder.rows[0])
                return;
            const emailId = crypto.randomUUID();
            const r2Key = `emails/${account.id}/${emailId}.eml`;
            await env.STORAGE.put(r2Key, rawEmail, {
                httpMetadata: { contentType: 'message/rfc822' },
                customMetadata: { emailId, messageId: mail.messageId || '', from: fromAddress, to: toAddress },
            });
            const textBody = mail.text || '';
            const htmlBody = mail.html || '';
            await env.STORAGE.put(bodyKey(r2Key), JSON.stringify({ text: textBody, html: htmlBody }), {
                httpMetadata: { contentType: 'application/json' },
            });
            const preview = textBody.substring(0, 200).replace(/\n/g, ' ');
            await db.query(`INSERT INTO emails (
          id, account_id, folder_id, message_id,
          from_name, from_address, to_name, to_address,
          subject, preview, r2_key, size, flags,
          is_read, is_starred, is_deleted, is_draft, received_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, FALSE, FALSE, FALSE, FALSE, NOW())`, [
                emailId, account.id, inboxFolder.rows[0].id,
                mail.messageId || null, fromName, fromAddress,
                toName, toAddress, mail.subject || '', preview,
                r2Key, rawEmail.byteLength, '',
            ]);
            const attachments = (mail.attachments || []).filter((att) => toBytes(att.content).byteLength > 0);
            for (const att of attachments) {
                const attId = crypto.randomUUID();
                const filename = sanitizeFilename(att.filename);
                const attKey = `attachments/${account.id}/${emailId}/${attId}_${filename}`;
                const bytes = toBytes(att.content);
                await env.STORAGE.put(attKey, bytes, {
                    httpMetadata: { contentType: att.mimeType || 'application/octet-stream' },
                });
                await db.query('INSERT INTO attachments (id, email_id, filename, content_type, size, r2_key, cid, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())', [attId, emailId, filename, att.mimeType || null, bytes.byteLength, attKey, att.contentId || null]);
            }
        }
        catch (error) {
            console.error('Error processing email:', error);
        }
        finally {
            await db.end();
        }
    },
};
