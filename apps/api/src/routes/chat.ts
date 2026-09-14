import { Hono } from "hono";
import { eq, and, desc, asc, sql } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js";
import { getObject, putObject, putBody, bodyKey } from "../lib/storage.js";
import { sendEmail } from "../lib/ses.js";
import { resolveLocalAccounts, deliverLocally, computeThreadId } from "../lib/deliver.js";

const chat = new Hono();

function makePreview(text: string): string {
  return (text || "").substring(0, 200).replace(/\s+/g, " ").trim();
}

async function getAccountByEmail(
  email: string,
  userId: string,
  tenantId: number | null
) {
  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        eq(schema.emailAccounts.email, email),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function getOwnedEmail(
  emailId: string,
  userId: string,
  tenantId: number | null
) {
  const rows = await db
    .select()
    .from(schema.emails)
    .innerJoin(
      schema.emailAccounts,
      eq(schema.emails.accountId, schema.emailAccounts.id),
    )
    .where(
      and(
        eq(schema.emails.id, emailId),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emails.tenantId, tenantId),
      ),
    )
    .limit(1);
  return rows[0]?.emails ?? null;
}

async function getFolderByName(accountId: string, name: string) {
  const rows = await db
    .select()
    .from(schema.folders)
    .where(
      and(eq(schema.folders.accountId, accountId), eq(schema.folders.name, name)),
    )
    .limit(1);
  return rows[0] ?? null;
}

// List threads
chat.get("/threads", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const tenantCond = tenantId == null ? sql`e.tenant_id IS NULL` : sql`e.tenant_id = ${tenantId}`;

  const rows = await db.execute(sql`
    SELECT DISTINCT ON (e.thread_id)
      e.thread_id,
      e.subject,
      e.preview,
      e.from_address,
      e.from_name,
      e.to_address,
      e.to_name,
      e.is_read,
      e.received_at,
      e.id AS last_email_id,
      COUNT(*) OVER (PARTITION BY e.thread_id) AS message_count
    FROM emails e
    JOIN email_accounts ea ON e.account_id = ea.id
    WHERE ea.user_id = ${userId}
      AND ${tenantCond}
      AND e.thread_id IS NOT NULL
      AND e.is_draft = FALSE
    ORDER BY e.thread_id, e.received_at DESC
  `);

  return c.json({
    threads: rows.rows.map((r: any) => ({
      threadId: r.thread_id,
      subject: r.subject,
      preview: r.preview,
      fromAddress: r.from_address,
      fromName: r.from_name,
      toAddress: r.to_address,
      toName: r.to_name,
      isRead: r.is_read,
      lastReceivedAt: r.received_at,
      lastEmailId: r.last_email_id,
      messageCount: parseInt(r.message_count),
    })),
  });
});

// Get thread messages
chat.get("/threads/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);
  const threadId = c.req.param("id");

  const rows = await db
    .select({ emails: schema.emails })
    .from(schema.emails)
    .innerJoin(
      schema.emailAccounts,
      eq(schema.emails.accountId, schema.emailAccounts.id),
    )
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        eq(schema.emails.threadId, threadId),
        eq(schema.emails.isDraft, false),
        tenantFilter(schema.emails.tenantId, tenantId),
      ),
    )
    .orderBy(asc(schema.emails.receivedAt));

  const messages = await Promise.all(
    rows.map(async (r) => {
      const body = await getObject(bodyKey(r.emails.r2Key));
      return {
        ...r.emails,
        bodyText: body?.text ?? "",
        bodyHtml: body?.html ?? "",
      };
    }),
  );

  return c.json({ messages });
});

// Reply to thread
chat.post("/reply", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const { from, to, subject, text, html, threadId, inReplyTo } = await c.req.json();

  if (!from || !to?.length || !subject || !threadId) {
    return c.json(
      { error: "from, to, subject, and threadId are required" },
      400,
    );
  }

  const account = await getAccountByEmail(from, userId, tenantId);
  if (!account) {
    return c.json(
      { error: "from must be one of your verified email accounts" },
      400,
    );
  }

  const toArray = Array.isArray(to) ? to : [to];
  const local = await resolveLocalAccounts(toArray);
  const externalTo = toArray.filter((a) => !local.has(a.trim().toLowerCase()));

  let messageId: string | null = null;
  if (externalTo.length) {
    try {
      messageId = await sendEmail({
        from,
        to: externalTo,
        subject,
        text: text || undefined,
        html: html || undefined,
      });
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  }

  await deliverLocally(local, {
    from,
    to: toArray,
    subject,
    text,
    html,
    inReplyTo: inReplyTo || null,
  });

  const id = crypto.randomUUID();
  const r2Key = `sent/${account.id}/${id}.eml`;
  await putObject(r2Key, text || "", html || "");
  await putBody(r2Key, text || "", html || "");

  let sentFolder = await getFolderByName(account.id, "Sent");
  if (!sentFolder) {
    const sId = crypto.randomUUID();
    await db.insert(schema.folders).values({
      id: sId,
      accountId: account.id,
      name: "Sent",
      syncUid: 2,
      uidValidity: Date.now(),
      tenantId,
    });
    sentFolder = { id: sId } as any;
  }

  const toAddresses = toArray.join(", ");

  await db.insert(schema.emails).values({
    id,
    accountId: account.id,
    folderId: sentFolder.id,
    fromAddress: from,
    toAddress: toAddresses,
    subject,
    preview: makePreview(text || ""),
    bodyText: text || "",
    r2Key,
    size: (text || "").length,
    isRead: true,
    isStarred: false,
    isDeleted: false,
    isDraft: false,
    inReplyTo: inReplyTo || null,
    threadId,
    tenantId,
  });

  await db.insert(schema.sentEmails).values({
    id: crypto.randomUUID(),
    accountId: account.id,
    fromAddress: from,
    toAddresses,
    subject,
    bodyText: text || "",
    bodyHtml: html || "",
    r2Key,
    sesMessageId: messageId || null,
    inReplyTo: inReplyTo || null,
    threadId,
    status: "sent",
    tenantId,
  });

  const body = await getObject(bodyKey(r2Key));
  const email = await getOwnedEmail(id, userId, tenantId);

  return c.json({
    success: true,
    message: { ...email, bodyText: body?.text ?? "", bodyHtml: body?.html ?? "" },
  });
});

export default chat;
