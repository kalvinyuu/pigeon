import { Hono } from "hono"
import { eq, and } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"

const unsubscribe = new Hono()

async function markUnsubscribed(token: string): Promise<boolean> {
  const rows = await db
    .select()
    .from(schema.campaignMessages)
    .where(eq(schema.campaignMessages.token, token))
    .limit(1)
  const recipient = rows[0]
  if (!recipient) return false

  const now = new Date()
  if (!recipient.unsubscribedAt) {
    await db
      .update(schema.campaignMessages)
      .set({ unsubscribedAt: now, status: "unsubscribed" })
      .where(eq(schema.campaignMessages.id, recipient.id))
  }
  if (recipient.contactId) {
    await db
      .update(schema.contacts)
      .set({ consentStatus: "unsubscribed", unsubscribedAt: now, updatedAt: now })
      .where(eq(schema.contacts.id, recipient.contactId))
  }
  const contact = recipient.contactId
    ? (
        await db
          .select()
          .from(schema.contacts)
          .where(eq(schema.contacts.id, recipient.contactId))
          .limit(1)
      )[0]
    : null
  if (contact?.email) {
    const tenantId = recipient.tenantId
    const existing = await db
      .select({ id: schema.suppressions.id })
      .from(schema.suppressions)
      .where(
        tenantId == null
          ? eq(schema.suppressions.email, contact.email)
          : and(
              eq(schema.suppressions.tenantId, tenantId),
              eq(schema.suppressions.email, contact.email),
            ),
      )
      .limit(1)
    if (!existing[0]) {
      await db.insert(schema.suppressions).values({
        tenantId: tenantId as number,
        email: contact.email,
        reason: "unsubscribe",
        source: "campaign",
      })
    }
  }
  return true
}

unsubscribe.get("/:token", async (c) => {
  const token = c.req.param("token")
  const ok = await markUnsubscribed(token)
  const body = ok
    ? "<h1>Unsubscribed</h1><p>You will not receive further marketing emails.</p>"
    : "<h1>Invalid link</h1><p>This unsubscribe link is not valid.</p>"
  return c.html(`<html><body style="font-family:sans-serif;padding:40px">${body}</body></html>`)
})

unsubscribe.post("/:token", async (c) => {
  const token = c.req.param("token")
  const ok = await markUnsubscribed(token)
  return c.json({ success: ok })
})

export default unsubscribe
