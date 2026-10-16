import PostalMime from "postal-mime"
import { neon } from "@neondatabase/serverless"

export interface Env {
  STORAGE: R2Bucket
  DATABASE_URL: string
}

async function toArrayBuffer(readable: ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
  const reader = readable.getReader()
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
  }
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const result = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result.buffer
}

const bodyKey = (r2Key: string) => r2Key.replace(/\.eml$/, "") + "/body.json"

const sanitizeFilename = (name: string | null) =>
  (name || "attachment").replace(/[\/\\]/g, "_").replace(/[\x00-\x1f]/g, "")

function toBytes(content: ArrayBuffer | Uint8Array | string): Uint8Array {
  if (typeof content === "string") return new TextEncoder().encode(content)
  if (content instanceof ArrayBuffer) return new Uint8Array(content)
  return content
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    const sql = neon(env.DATABASE_URL)

    try {
      const rawEmail = await toArrayBuffer(message.raw)
      const parser = new PostalMime()
      const mail = await parser.parse(rawEmail)

      const fromName = mail.from?.name || ""
      const fromAddress = mail.from?.address || ""
      const toName = mail.to?.[0]?.name || ""
      const toAddress = mail.to?.[0]?.address || ""

      if (!fromAddress || !toAddress) return

      const domain = toAddress.toLowerCase().split("@")[1]
      if (!domain) return

      const accountRows = await sql`
        SELECT ea.* FROM email_accounts ea
          WHERE ea.domain = ${domain} AND (ea.email = ${toAddress.toLowerCase()} OR ea.is_catch_all = TRUE)
          LIMIT 1
      `

      if (!accountRows[0]) return
      const account = accountRows[0]

      const inboxFolderRows = await sql`
        SELECT id FROM folders WHERE account_id = ${account.id} AND name = 'Inbox' LIMIT 1
      `

      if (!inboxFolderRows[0]) return

      const emailId = crypto.randomUUID()
      const r2Key = `emails/${account.id}/${emailId}.eml`

      await env.STORAGE.put(r2Key, rawEmail, {
        httpMetadata: { contentType: "message/rfc822" },
        customMetadata: {
          emailId,
          messageId: mail.messageId || "",
          from: fromAddress,
          to: toAddress,
        },
      })

      const textBody = mail.text || ""
      const htmlBody = mail.html || ""
      await env.STORAGE.put(bodyKey(r2Key), JSON.stringify({ text: textBody, html: htmlBody }), {
        httpMetadata: { contentType: "application/json" },
      })

      const preview = textBody.substring(0, 200).replace(/\n/g, " ")

      const normSubject = (mail.subject || "").replace(/^(re|fwd?):\s*/i, "").trim()
      const participants = [fromAddress.toLowerCase(), toAddress.toLowerCase()].sort().join("|")
      const threadId = `${account.id}:${normSubject.toLowerCase()}:${participants}`

      await sql`
        INSERT INTO emails (
          id, account_id, folder_id, message_id,
          from_name, from_address, to_name, to_address,
          subject, preview, body_text, r2_key, size, flags,
          is_read, is_starred, is_deleted, is_draft,
          in_reply_to, thread_id, tenant_id, received_at
        ) VALUES (${emailId}, ${account.id}, ${inboxFolderRows[0].id}, ${mail.messageId || null}, ${fromName}, ${fromAddress}, ${toName}, ${toAddress}, ${mail.subject || ""}, ${preview}, ${textBody}, ${r2Key}, ${rawEmail.byteLength}, '', FALSE, FALSE, FALSE, FALSE, ${mail.inReplyTo || null}, ${threadId}, ${account.tenant_id}, NOW())
      `

      const attachments = (mail.attachments || []).filter(
        (att) => toBytes(att.content).byteLength > 0,
      )
      for (const att of attachments) {
        const attId = crypto.randomUUID()
        const filename = sanitizeFilename(att.filename)
        const attKey = `attachments/${account.id}/${emailId}/${attId}_${filename}`
        const bytes = toBytes(att.content)

        await env.STORAGE.put(attKey, bytes, {
          httpMetadata: { contentType: att.mimeType || "application/octet-stream" },
        })

        await sql`
          INSERT INTO attachments (id, email_id, filename, content_type, size, r2_key, cid, tenant_id, created_at)
          VALUES (${attId}, ${emailId}, ${filename}, ${att.mimeType || null}, ${bytes.byteLength}, ${attKey}, ${att.contentId || null}, ${account.tenant_id}, NOW())
        `
      }

      if (fromAddress.toLowerCase().split("@")[1] !== account.domain) {
        const existingContact = await sql`
          SELECT id FROM contacts WHERE email = ${fromAddress.toLowerCase()} AND tenant_id = ${account.tenant_id} LIMIT 1
        `
        if (existingContact[0]) {
          await sql`
            UPDATE contacts SET last_activity = NOW(), updated_at = NOW()
            WHERE id = ${existingContact[0].id}
          `
        } else {
          await sql`
            INSERT INTO contacts (tenant_id, email, name, source, original_email_id, last_activity)
            VALUES (${account.tenant_id}, ${fromAddress.toLowerCase()}, ${fromName || null}, 'email', ${emailId}, NOW())
          `
        }
      }

      const replyRef = (mail.inReplyTo || "").replace(/[<>]/g, "").trim()
      if (replyRef) {
        const cm = await sql`
          SELECT cm.id, cm.campaign_id, cm.tenant_id
          FROM campaign_messages cm
          WHERE cm.message_id = ${replyRef} OR cm.message_id = '<' || ${replyRef} || '>'
          LIMIT 1
        `
        if (cm[0]) {
          await sql`
            INSERT INTO campaign_responses (campaign_id, campaign_message_id, email_id, tenant_id)
            VALUES (${cm[0].campaign_id}, ${cm[0].id}, ${emailId}, ${cm[0].tenant_id ?? account.tenant_id})
          `
        }
      }
    } catch (error) {
      console.error("Error processing email:", error)
    }
  },
}
