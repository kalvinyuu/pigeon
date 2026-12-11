// Shared ingest for JMAP-synced mail. Mirrors the CF email worker's pipeline:
// raw .eml + parsed body in R2, metadata + attachments in Postgres.

import PostalMime from "postal-mime"
import { and, eq, or, isNull } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { putBinary, putBody } from "./storage.js"
import { attachToEmail, type PendingAttachment } from "./attachments.js"

export interface IngestInput {
  account: { id: string; tenantId?: number | null }
  raw: Uint8Array
  jmapEmailId: string
  threadId?: string | null
  mailboxFolderId: string | null
  keywords?: Record<string, boolean>
  receivedAt?: string | null
  preview?: string | null
  size?: number | null
}

function makePreview(text: string): string {
  return (text || "").substring(0, 200).replace(/\s+/g, " ").trim()
}

function addrList(list: { name?: string; address?: string }[] | undefined): string {
  return (list ?? [])
    .filter((a) => a.address)
    .map((a) => (a.name ? `${a.name} <${a.address}>` : a.address!))
    .join(", ")
}

export async function ingestRawEmail(input: IngestInput): Promise<string> {
  const { account, raw, jmapEmailId } = input
  const tenantId = account.tenantId ?? null

  const parser = new PostalMime()
  const mail = await parser.parse(raw)
  const from = mail.from
  const fromAddress = (from?.address || "").toLowerCase()
  const fromName = from?.name || ""
  const toAddresses = addrList(mail.to)
  const ccAddresses = addrList(mail.cc)
  const bccAddresses = addrList(mail.bcc)
  const primaryTo = mail.to?.[0]

  const keywords = input.keywords ?? {}
  const isRead = Boolean(keywords.$seen)
  const isStarred = Boolean(keywords.$flagged)
  const isDraft = Boolean(keywords.$draft)
  const isDeleted = Boolean(keywords.$deleted)

  const existing = await db
    .select({ id: schema.emails.id })
    .from(schema.emails)
    .where(
      and(
        eq(schema.emails.accountId, account.id),
        or(
          eq(schema.emails.jmapEmailId, jmapEmailId),
          mail.messageId ? eq(schema.emails.messageId, mail.messageId) : isNull(schema.emails.id),
        ),
      ),
    )
    .limit(1)

  if (existing[0]) {
    await db
      .update(schema.emails)
      .set({
        jmapEmailId,
        folderId: input.mailboxFolderId,
        isRead,
        isStarred,
        isDraft,
        isDeleted,
      })
      .where(eq(schema.emails.id, existing[0].id))
    return existing[0].id
  }

  const emailId = crypto.randomUUID()
  const r2Key = `emails/${account.id}/${emailId}.eml`
  await putBinary(r2Key, raw, "message/rfc822")
  await putBody(r2Key, mail.text || "", mail.html || "")

  const receivedAt = input.receivedAt
    ? new Date(input.receivedAt)
    : mail.date
      ? new Date(mail.date)
      : new Date()

  await db.insert(schema.emails).values({
    id: emailId,
    accountId: account.id,
    folderId: input.mailboxFolderId,
    messageId: mail.messageId ?? null,
    fromName,
    fromAddress,
    toName: primaryTo?.name ?? "",
    toAddress: toAddresses,
    cc: ccAddresses || null,
    bcc: bccAddresses || null,
    replyTo: mail.replyTo?.[0]?.address ?? null,
    subject: mail.subject ?? "",
    preview: input.preview || makePreview(mail.text || ""),
    bodyText: mail.text || "",
    r2Key,
    size: input.size ?? raw.byteLength,
    flags: Object.keys(keywords).join(" "),
    isRead,
    isStarred,
    isDeleted,
    isDraft,
    jmapEmailId,
    inReplyTo: mail.inReplyTo ?? null,
    threadId: input.threadId ?? null,
    tenantId,
    receivedAt,
  })

  const files: PendingAttachment[] = (mail.attachments ?? [])
    .filter((att) => att.content)
    .map((att) => {
      const bytes =
        typeof att.content === "string"
          ? new TextEncoder().encode(att.content)
          : new Uint8Array(att.content as ArrayBuffer)
      return {
        id: crypto.randomUUID(),
        filename: (att.filename || "attachment").replace(/[/\\]/g, "_"),
        contentType: att.mimeType || "application/octet-stream",
        size: bytes.byteLength,
        cid: att.contentId || null,
        bytes,
      }
    })
    .filter((f) => f.bytes.byteLength > 0)

  if (files.length) await attachToEmail(emailId, account.id, tenantId, files)

  // Campaign replies are matched on the Message-ID the outbound message used.
  // Same rule as the Cloudflare email worker; failures here must not drop mail.
  const replyRef = (mail.inReplyTo || "").replace(/[<>]/g, "").trim()
  if (replyRef) {
    try {
      const sent = await db
        .select({
          id: schema.campaignMessages.id,
          campaignId: schema.campaignMessages.campaignId,
          tenantId: schema.campaignMessages.tenantId,
        })
        .from(schema.campaignMessages)
        .where(
          or(
            eq(schema.campaignMessages.messageId, replyRef),
            eq(schema.campaignMessages.messageId, `<${replyRef}>`),
          ),
        )
        .limit(1)
      if (sent[0]) {
        await db.insert(schema.campaignResponses).values({
          campaignId: sent[0].campaignId,
          campaignMessageId: sent[0].id,
          emailId,
          tenantId: sent[0].tenantId ?? tenantId,
        })
      }
    } catch {}
  }

  return emailId
}
