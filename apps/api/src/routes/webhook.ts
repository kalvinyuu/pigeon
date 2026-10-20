import { Hono } from "hono"
import { eq } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"

const webhook = new Hono()

webhook.post("/ses", async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: "bad body" }, 400)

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
