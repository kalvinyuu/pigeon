import { Hono } from "hono"
import { eq, and, desc, asc, inArray, sql } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"
import {
  getObject,
  putObject,
  putBody,
  putBinary,
  deleteObjects,
  getObjectStream,
  bodyKey,
} from "../lib/storage.js"
import { sendRawEmail } from "../lib/ses.js"
import {
  appendToSent,
  destroyJmapEmail,
  moveJmapEmail,
  moveJmapEmailToMailbox,
  setJmapKeywords,
} from "../lib/jmap-actions.js"
import { resolveLocalAccounts, deliverLocally } from "../lib/deliver.js"
import { loadUploads, attachToEmail, cleanupUploads, repointUploads } from "../lib/attachments.js"
import { buildMimeMessage } from "../lib/mime.js"
import { captureContactFromEmail } from "../lib/contacts.js"

const emails = new Hono()

function makePreview(text: string): string {
  return (text || "").substring(0, 200).replace(/\s+/g, " ").trim()
}

function computeThreadId(
  accountId: string,
  fromAddr: string,
  toAddr: string,
  subject: string,
): string {
  const normSubject = (subject || "")
    .replace(/^(re|fwd?):\s*/i, "")
    .trim()
    .toLowerCase()
  const participants = [fromAddr.toLowerCase(), toAddr.toLowerCase()].sort().join("|")
  return `${accountId}:${normSubject}:${participants}`
}

async function getOwnedEmail(emailId: string, userId: string, tenantId: number | null) {
  const rows = await db
    .select()
    .from(schema.emails)
    .innerJoin(schema.emailAccounts, eq(schema.emails.accountId, schema.emailAccounts.id))
    .where(
      and(
        eq(schema.emails.id, emailId),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emails.tenantId, tenantId),
      ),
    )
    .limit(1)
  return rows[0]?.emails ?? null
}

async function getAccountByEmail(email: string, userId: string, tenantId: number | null) {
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
    .limit(1)
  return rows[0] ?? null
}

async function getAccountById(accountId: string, tenantId: number | null) {
  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, accountId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

async function getFirstAccount(userId: string, tenantId: number | null) {
  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .orderBy(asc(schema.emailAccounts.createdAt))
    .limit(1)
  return rows[0] ?? null
}

async function getFolderByName(accountId: string, name: string) {
  const rows = await db
    .select()
    .from(schema.folders)
    .where(and(eq(schema.folders.accountId, accountId), eq(schema.folders.name, name)))
    .limit(1)
  return rows[0] ?? null
}

emails.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const folderId = c.req.query("folderId")
  const limit = Math.min(parseInt(c.req.query("limit") || "50"), 100)
  const offset = parseInt(c.req.query("offset") || "0")

  const baseConditions = [
    eq(schema.emailAccounts.userId, userId),
    tenantFilter(schema.emails.tenantId, tenantId),
  ]

  const rows = await db
    .select({ emails: schema.emails })
    .from(schema.emails)
    .innerJoin(schema.emailAccounts, eq(schema.emails.accountId, schema.emailAccounts.id))
    .where(and(...baseConditions, ...(folderId ? [eq(schema.emails.folderId, folderId)] : [])))
    .orderBy(
      sql`${schema.emails.receivedAt} DESC NULLS LAST`,
      desc(schema.emails.createdAt),
      desc(schema.emails.id),
    )
    .limit(limit)
    .offset(offset)

  return c.json({ emails: rows.map((r) => r.emails), limit, offset })
})

emails.get("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const email = await getOwnedEmail(id, userId, tenantId)
  if (!email) return c.json({ error: "Email not found" }, 404)

  const body = await getObject(bodyKey(email.r2Key))

  const attRows = await db
    .select()
    .from(schema.attachments)
    .where(eq(schema.attachments.emailId, id))

  return c.json({ email, text: body?.text ?? "", html: body?.html ?? "", attachments: attRows })
})

emails.get("/:id/attachments/:attachmentId", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const emailId = c.req.param("id")
  const attachmentId = c.req.param("attachmentId")

  const email = await getOwnedEmail(emailId, userId, tenantId)
  if (!email) return c.json({ error: "Email not found" }, 404)

  const rows = await db
    .select()
    .from(schema.attachments)
    .where(and(eq(schema.attachments.id, attachmentId), eq(schema.attachments.emailId, emailId)))
    .limit(1)
  if (rows.length === 0) return c.json({ error: "Attachment not found" }, 404)

  const att = rows[0]
  const obj = await getObjectStream(att.r2Key)
  if (!obj) return c.json({ error: "Attachment body not found" }, 404)

  const inline = c.req.query("inline") === "1"
  const encoded = encodeURIComponent(att.filename || "attachment")
  return new Response(obj.body, {
    headers: {
      "Content-Type": att.contentType || "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`,
      ...(att.size ? { "Content-Length": String(att.size) } : {}),
    },
  })
})

emails.post("/attachments", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const body = await c.req.parseBody()
  const file = body["file"]
  if (!(file instanceof File)) return c.json({ error: "file is required" }, 400)
  if (file.size === 0) return c.json({ error: "file is empty" }, 400)
  if (file.size > 25 * 1024 * 1024) return c.json({ error: "file is larger than 25 MB" }, 413)

  const bytes = new Uint8Array(await file.arrayBuffer())
  const filename = (file.name || "attachment").replace(/[\/\\]/g, "_")
  const id = crypto.randomUUID()
  const r2Key = `uploads/${tenantId ?? "none"}/${id}_${filename}`
  await putBinary(r2Key, bytes, file.type || "application/octet-stream")

  await db.insert(schema.attachments).values({
    id,
    emailId: null,
    filename,
    contentType: file.type || null,
    size: bytes.byteLength,
    r2Key,
    tenantId,
  })

  return c.json({
    success: true,
    attachment: {
      id,
      filename,
      contentType: file.type || null,
      size: bytes.byteLength,
      cid: null,
    },
  })
})

emails.delete("/attachments/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const rows = await db
    .select()
    .from(schema.attachments)
    .where(and(eq(schema.attachments.id, id), tenantFilter(schema.attachments.tenantId, tenantId)))
    .limit(1)
  if (rows.length === 0) return c.json({ error: "Not found" }, 404)

  await db.delete(schema.attachments).where(eq(schema.attachments.id, id))
  await deleteObjects([rows[0].r2Key])
  return c.json({ success: true })
})

emails.post("/drafts", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const { from, to, cc, bcc, subject, text, html, attachments } = await c.req.json()
  const account = from
    ? await getAccountByEmail(from, userId, tenantId)
    : await getFirstAccount(userId, tenantId)
  if (!account) return c.json({ error: "No email account found." }, 400)

  let draftsFolder = await getFolderByName(account.id, "Drafts")
  if (!draftsFolder) {
    const draftId = crypto.randomUUID()
    await db.insert(schema.folders).values({
      id: draftId,
      accountId: account.id,
      name: "Drafts",
      syncUid: 3,
      uidValidity: Date.now(),
      tenantId,
    })
    draftsFolder = { id: draftId, name: "Drafts" } as any
  }

  const id = crypto.randomUUID()
  const r2Key = `drafts/${account.id}/${id}.eml`
  await putObject(r2Key, text || "", html || "")
  await putBody(r2Key, text || "", html || "")

  await db.insert(schema.emails).values({
    id,
    accountId: account.id,
    folderId: draftsFolder.id,
    fromAddress: account.email,
    toAddress: to || "",
    cc: cc || null,
    bcc: bcc || null,
    subject: subject || "",
    preview: makePreview(text || ""),
    bodyText: text || "",
    r2Key,
    size: (text || "").length,
    isRead: false,
    isStarred: false,
    isDeleted: false,
    isDraft: true,
    tenantId,
  })

  if (attachments?.length) await repointUploads(id, attachments, tenantId)

  return c.json({ success: true, id })
})

emails.put("/drafts/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const { from, to, cc, bcc, subject, text, html, attachments } = await c.req.json()

  const email = await getOwnedEmail(id, userId, tenantId)
  if (!email || !email.isDraft) return c.json({ error: "Draft not found" }, 404)

  await putBody(email.r2Key, text || "", html || "")

  await db
    .update(schema.emails)
    .set({
      fromAddress: from || email.fromAddress,
      toAddress: to || "",
      cc: cc || "",
      bcc: bcc || "",
      subject: subject || "",
      preview: makePreview(text || ""),
      bodyText: text || "",
      size: (text || "").length,
    })
    .where(eq(schema.emails.id, id))

  if (Array.isArray(attachments)) {
    const keep = attachments as string[]
    const current = await db
      .select({ id: schema.attachments.id })
      .from(schema.attachments)
      .where(eq(schema.attachments.emailId, id))
    const remove = current.filter((r) => !keep.includes(r.id))
    if (remove.length) {
      const rmRows = await db
        .select({ r2Key: schema.attachments.r2Key })
        .from(schema.attachments)
        .where(
          inArray(
            schema.attachments.id,
            remove.map((r) => r.id),
          ),
        )
      await db.delete(schema.attachments).where(
        inArray(
          schema.attachments.id,
          remove.map((r) => r.id),
        ),
      )
      await deleteObjects(rmRows.map((r) => r.r2Key))
    }
    await repointUploads(id, keep, tenantId)
  }

  return c.json({ success: true })
})

emails.post("/send", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const {
    from,
    to,
    cc,
    bcc,
    subject,
    text,
    html,
    replyTo,
    inReplyTo,
    threadId,
    attachments,
    draftId,
  } = await c.req.json()

  if (!from || !to?.length || !subject) {
    return c.json({ error: "from, to, and subject are required" }, 400)
  }

  const account = await getAccountByEmail(from, userId, tenantId)
  if (!account) {
    return c.json({ error: "from must be one of your verified email accounts" }, 400)
  }

  if (draftId) {
    const draft = await getOwnedEmail(draftId, userId, tenantId)
    if (!draft || !draft.isDraft) return c.json({ error: "Draft not found" }, 404)
  }

  const toArray = Array.isArray(to) ? to : [to]
  const ccArray = cc?.length ? (Array.isArray(cc) ? cc : [cc]) : []
  const bccArray = bcc?.length ? (Array.isArray(bcc) ? bcc : [bcc]) : []

  const files = await loadUploads(attachments, tenantId, draftId)

  const local = await resolveLocalAccounts([...toArray, ...ccArray, ...bccArray])
  const isLocal = (a: string) => local.has(a.trim().toLowerCase())
  const externalTo = toArray.filter((a) => !isLocal(a))
  const externalCc = ccArray.filter((a) => !isLocal(a))
  const externalBcc = bccArray.filter((a) => !isLocal(a))

  const rawMime = buildMimeMessage({
    from,
    to: toArray,
    cc: ccArray,
    // Bcc is a delivery instruction, not a header: putting it in the raw
    // message would leak every blind recipient to the To/Cc readers.
    bcc: [],
    replyTo,
    subject,
    text,
    html,
    attachments: files.map((f) => ({
      filename: f.filename,
      contentType: f.contentType || "application/octet-stream",
      bytes: f.bytes,
      cid: f.cid,
    })),
  })
  // The Sent copy keeps Bcc, so the sender can see who was on it.
  const rawForSent = bccArray.length
    ? buildMimeMessage({
        from,
        to: toArray,
        cc: ccArray,
        bcc: bccArray,
        replyTo,
        subject,
        text,
        html,
        attachments: files.map((f) => ({
          filename: f.filename,
          contentType: f.contentType || "application/octet-stream",
          bytes: f.bytes,
          cid: f.cid,
        })),
      })
    : rawMime

  let messageId: string | null = null
  if (externalTo.length || externalCc.length || externalBcc.length) {
    try {
      for (const addr of [...externalTo, ...externalCc, ...externalBcc]) {
        await captureContactFromEmail(addr, "", tenantId)
      }
      messageId = await sendRawEmail({
        from,
        to: externalTo,
        ...(externalCc.length ? { cc: externalCc } : {}),
        ...(externalBcc.length ? { bcc: externalBcc } : {}),
        replyTo,
        raw: rawMime,
      })
    } catch (e: any) {
      return c.json({ error: e.message }, 500)
    }
  }

  await deliverLocally(local, {
    from,
    to: toArray,
    cc: ccArray,
    bcc: bccArray,
    subject,
    text,
    html,
    inReplyTo: inReplyTo || null,
    attachments: files,
  })

  const id = crypto.randomUUID()
  const r2Key = `sent/${account.id}/${id}.eml`
  await putObject(r2Key, text || "", html || "")
  await putBody(r2Key, text || "", html || "")

  let sentFolder = await getFolderByName(account.id, "Sent")
  if (!sentFolder) {
    const sId = crypto.randomUUID()
    await db.insert(schema.folders).values({
      id: sId,
      accountId: account.id,
      name: "Sent",
      syncUid: 2,
      uidValidity: Date.now(),
      tenantId,
    })
    sentFolder = { id: sId, name: "Sent" } as any
  }

  const toAddresses = toArray.join(", ")
  const computedThreadId = threadId || computeThreadId(account.id, from, toArray[0], subject)

  await db.insert(schema.emails).values({
    id,
    accountId: account.id,
    folderId: sentFolder.id,
    fromAddress: from,
    toAddress: toAddresses,
    cc: cc ? (Array.isArray(cc) ? cc.join(", ") : cc) : null,
    bcc: bcc ? (Array.isArray(bcc) ? bcc.join(", ") : bcc) : null,
    replyTo: replyTo || null,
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
    threadId: computedThreadId,
    tenantId,
  })

  const jmapEmailId = await appendToSent(account, rawForSent)
  if (jmapEmailId) {
    await db.update(schema.emails).set({ jmapEmailId }).where(eq(schema.emails.id, id))
  }

  await db.insert(schema.sentEmails).values({
    id: crypto.randomUUID(),
    accountId: account.id,
    fromAddress: from,
    toAddresses,
    cc: cc ? (Array.isArray(cc) ? cc.join(", ") : cc) : null,
    bcc: bcc ? (Array.isArray(bcc) ? bcc.join(", ") : bcc) : null,
    subject,
    bodyText: text || "",
    bodyHtml: html || "",
    r2Key,
    sesMessageId: messageId || null,
    inReplyTo: inReplyTo || null,
    threadId: computedThreadId,
    status: "sent",
    tenantId,
  })

  if (files.length) {
    await attachToEmail(id, account.id, tenantId, files)
    await cleanupUploads(attachments, tenantId)
  }

  return c.json({ success: true, messageId, emailId: id })
})

emails.patch("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const email = await getOwnedEmail(id, userId, tenantId)
  if (!email) return c.json({ error: "Email not found" }, 404)

  const { isRead, isStarred, isDeleted, folderId } = await c.req.json()

  const account = await getAccountById(email.accountId, tenantId)
  if (account?.jmapPasswordEnc && email.jmapEmailId) {
    try {
      if (typeof isRead === "boolean" || typeof isStarred === "boolean") {
        await setJmapKeywords(account, email.jmapEmailId, { isRead, isStarred })
      }
      if (isDeleted === true) {
        await moveJmapEmail(account, email.jmapEmailId, "trash")
      } else if (isDeleted === false) {
        await moveJmapEmail(account, email.jmapEmailId, "inbox")
      }
      if (typeof folderId === "string" && folderId !== email.folderId) {
        const folder = await db
          .select({ jmapMailboxId: schema.folders.jmapMailboxId })
          .from(schema.folders)
          .where(
            and(eq(schema.folders.id, folderId), eq(schema.folders.accountId, email.accountId)),
          )
          .limit(1)
        if (folder[0]?.jmapMailboxId) {
          await moveJmapEmailToMailbox(account, email.jmapEmailId, folder[0].jmapMailboxId)
        }
      }
    } catch (err: any) {
      return c.json({ error: err.message || "Mail server rejected the change" }, 502)
    }
  }

  const updates: Record<string, any> = {}
  if (typeof isRead === "boolean") updates.isRead = isRead
  if (typeof isStarred === "boolean") updates.isStarred = isStarred
  if (typeof isDeleted === "boolean") updates.isDeleted = isDeleted
  if (typeof folderId === "string") updates.folderId = folderId

  if (Object.keys(updates).length > 0) {
    await db.update(schema.emails).set(updates).where(eq(schema.emails.id, id))
  }

  return c.json({ success: true })
})

emails.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const email = await getOwnedEmail(id, userId, tenantId)
  if (!email) return c.json({ error: "Email not found" }, 404)

  const account = await getAccountById(email.accountId, tenantId)
  if (account?.jmapPasswordEnc && email.jmapEmailId) {
    try {
      await destroyJmapEmail(account, email.jmapEmailId)
    } catch (err: any) {
      return c.json({ error: err.message || "Mail server rejected the delete" }, 502)
    }
  }

  const attRows = await db
    .select({ r2Key: schema.attachments.r2Key })
    .from(schema.attachments)
    .where(eq(schema.attachments.emailId, id))

  const keys = [email.r2Key, bodyKey(email.r2Key), ...attRows.map((r) => r.r2Key)].filter(Boolean)
  await deleteObjects(keys)

  await db.delete(schema.emails).where(eq(schema.emails.id, id))
  return c.json({ success: true })
})

export default emails
