import { Hono } from "hono"
import { createVerify, X509Certificate } from "node:crypto"
import { eq } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"

const webhook = new Hono()

async function verifySnsSignature(body: any): Promise<boolean> {
  if (!body?.Signature || !body?.SigningCertURL) return false
  let url: URL
  try {
    url = new URL(body.SigningCertURL)
  } catch {
    return false
  }
  if (url.protocol !== "https:") return false
  if (url.hostname !== "sns.amazonaws.com" && !url.hostname.endsWith(".amazonaws.com")) return false
  // Only allow the documented SNS certificate hosts.
  if (!url.pathname.endsWith(".pem")) return false

  let pem: string
  try {
    const res = await fetch(body.SigningCertURL)
    if (!res.ok) return false
    pem = await res.text()
  } catch {
    return false
  }

  const fields: string[] = []
  const type = body.Type
  if (type === "Notification") {
    fields.push("Message", body.Message)
    if (body.MessageId) fields.push("MessageId", body.MessageId)
    if (body.Subject) fields.push("Subject", body.Subject)
    fields.push("Timestamp", body.Timestamp)
    fields.push("TopicArn", body.TopicArn)
    fields.push("Type", body.Type)
  } else if (type === "SubscriptionConfirmation" || type === "UnsubscribeConfirmation") {
    fields.push("Message", body.Message)
    fields.push("MessageId", body.MessageId)
    fields.push("SubscribeURL", body.SubscribeURL)
    fields.push("Timestamp", body.Timestamp)
    fields.push("Token", body.Token)
    fields.push("TopicArn", body.TopicArn)
    fields.push("Type", body.Type)
  } else {
    return false
  }
  let str = ""
  for (let i = 0; i < fields.length; i += 2) {
    str += `${fields[i]}
${fields[i + 1]}
`
  }

  const hash = body.SignatureVersion === "2" ? "RSA-SHA256" : "RSA-SHA1"
  try {
    const cert = new X509Certificate(pem)
    const verify = createVerify(hash)
    verify.update(str)
    verify.end()
    return verify.verify(cert.publicKey, body.Signature, "base64")
  } catch {
    return false
  }
}

webhook.post("/ses", async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: "bad body" }, 400)

  const ok = await verifySnsSignature(body)
  if (!ok) return c.json({ error: "invalid signature" }, 403)

  if (body.Type === "SubscriptionConfirmation") {
    if (body.SubscribeURL) {
      try {
        await fetch(body.SubscribeURL)
      } catch {}
    }
    return c.json({ success: true })
  }

  if (body.Type !== "Notification") return c.json({ success: true })

  const topicArn = process.env.SNS_TOPIC_ARN
  if (topicArn && body.TopicArn && body.TopicArn !== topicArn) {
    return c.json({ error: "bad topic" }, 403)
  }

  let event: any
  try {
    event = typeof body.Message === "string" ? JSON.parse(body.Message) : body.Message
  } catch {
    return c.json({ success: true })
  }

  const eventType = event?.eventType || event?.notificationType
  const messageId = event?.mail?.messageId

  const recipients = messageId
    ? await db
        .select()
        .from(schema.campaignMessages)
        .where(eq(schema.campaignMessages.sesMessageId, messageId))
    : []

  const now = new Date()

  if (eventType === "Bounce") {
    for (const r of recipients) {
      await db
        .update(schema.campaignMessages)
        .set({ bouncedAt: now, status: "bounced" })
        .where(eq(schema.campaignMessages.id, r.id))
      if (r.contactId) {
        await db
          .update(schema.contacts)
          .set({ consentStatus: "bounced", bouncedAt: now, updatedAt: now })
          .where(eq(schema.contacts.id, r.contactId))
        const contact = (
          await db
            .select()
            .from(schema.contacts)
            .where(eq(schema.contacts.id, r.contactId))
            .limit(1)
        )[0]
        if (contact?.email && r.tenantId != null) {
          const existing = await db
            .select({ id: schema.suppressions.id })
            .from(schema.suppressions)
            .where(andEq(r.tenantId, contact.email))
            .limit(1)
          if (!existing[0]) {
            await db.insert(schema.suppressions).values({
              tenantId: r.tenantId,
              email: contact.email,
              reason: "bounce",
              source: "ses",
            })
          }
        }
      }
    }
  } else if (eventType === "Complaint") {
    for (const r of recipients) {
      await db
        .update(schema.campaignMessages)
        .set({ complainedAt: now, status: "complained" })
        .where(eq(schema.campaignMessages.id, r.id))
      if (r.contactId) {
        await db
          .update(schema.contacts)
          .set({ consentStatus: "complained", complainedAt: now, updatedAt: now })
          .where(eq(schema.contacts.id, r.contactId))
        const contact = (
          await db
            .select()
            .from(schema.contacts)
            .where(eq(schema.contacts.id, r.contactId))
            .limit(1)
        )[0]
        if (contact?.email && r.tenantId != null) {
          const existing = await db
            .select({ id: schema.suppressions.id })
            .from(schema.suppressions)
            .where(andEq(r.tenantId, contact.email))
            .limit(1)
          if (!existing[0]) {
            await db.insert(schema.suppressions).values({
              tenantId: r.tenantId,
              email: contact.email,
              reason: "complaint",
              source: "ses",
            })
          }
        }
      }
    }
  } else if (eventType === "Open") {
    for (const r of recipients) {
      if (!r.openedAt) {
        await db
          .update(schema.campaignMessages)
          .set({ openedAt: now })
          .where(eq(schema.campaignMessages.id, r.id))
      }
    }
  } else if (eventType === "Click") {
    for (const r of recipients) {
      if (!r.clickedAt) {
        await db
          .update(schema.campaignMessages)
          .set({ clickedAt: now })
          .where(eq(schema.campaignMessages.id, r.id))
      }
    }
  }

  return c.json({ success: true })
})

import { and, eq as eqFn } from "drizzle-orm"
function andEq(tenantId: number, email: string) {
  return and(eqFn(schema.suppressions.tenantId, tenantId), eqFn(schema.suppressions.email, email))
}

export default webhook
