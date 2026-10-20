import { Hono } from "hono"
import { eq, and } from "drizzle-orm"
import { createHmac } from "node:crypto"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"
import { sendEmail } from "../lib/ses.js"

const subscribe = new Hono()
const APP_URL = process.env.APP_URL || "https://pigeon.shopg41.com"

function secret(): string {
  return process.env.BETTER_AUTH_SECRET || "pigeon-dev-secret"
}

function sign(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const sig = createHmac("sha256", secret()).update(body).digest("base64url")
  return `${body}.${sig}`
}

function verify(token: string): Record<string, unknown> | null {
  const parts = token.split(".")
  if (parts.length !== 2) return null
  const [body, sig] = parts
  const expected = createHmac("sha256", secret()).update(body).digest("base64url")
  if (sig !== expected) return null
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
    if (typeof payload.exp === "number" && payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

// Public double opt-in request.
subscribe.post("/", async (c) => {
  const tenantId = getTenantId(c)
  if (tenantId == null) return c.json({ error: "Tenant required" }, 400)
  const body = await c.req.json().catch(() => ({}))
  const email = String(body?.email || "")
    .trim()
    .toLowerCase()
  if (!email || !email.includes("@")) return c.json({ error: "valid email is required" }, 400)

  const existing = await db
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.email, email), eq(schema.contacts.tenantId, tenantId)))
    .limit(1)

  let contact = existing[0]
  if (!contact) {
    const rows = await db
      .insert(schema.contacts)
      .values({
        tenantId: tenantId as number,
        email,
        name: body?.name ? String(body.name).trim() : null,
        source: "form",
        consentStatus: "pending",
        consentSource: "double_opt_in",
      })
      .returning()
    contact = rows[0]
  } else if (contact.consentStatus !== "subscribed") {
    await db
      .update(schema.contacts)
      .set({ consentStatus: "pending", consentSource: "double_opt_in", updatedAt: new Date() })
      .where(eq(schema.contacts.id, contact.id))
  } else {
    return c.json({ success: true })
  }

  const token = sign({
    contactId: contact.id,
    email,
    tenantId,
    exp: Date.now() + 1000 * 60 * 60 * 24,
  })

  const confirmUrl = `${APP_URL}/confirm/${token}`
  const from = process.env.AGENT_NOTIFY_FROM || ""
  const accounts = await db
    .select({ email: schema.emailAccounts.email })
    .from(schema.emailAccounts)
    .where(eq(schema.emailAccounts.tenantId, tenantId))
    .limit(1)
  const sender = from || accounts[0]?.email
  if (sender) {
    await sendEmail({
      from: sender,
      to: [email],
      subject: "Confirm your subscription",
      text: `Please confirm your subscription by visiting: ${confirmUrl}`,
      html: `<p>Please confirm your subscription by clicking <a href="${confirmUrl}">this link</a>.</p>`,
    }).catch(() => {})
  }

  return c.json({ success: true })
})

// Public confirmation.
const confirmRoute = new Hono()
confirmRoute.get("/:token", async (c) => {
  const token = c.req.param("token")
  const payload = verify(token)
  if (!payload || typeof payload.contactId !== "number") {
    return c.html("<html><body><h1>Invalid link</h1></body></html>", 400)
  }
  const contactId = payload.contactId as number
  const rows = await db
    .select()
    .from(schema.contacts)
    .where(eq(schema.contacts.id, contactId))
    .limit(1)
  const contact = rows[0]
  if (!contact) return c.html("<html><body><h1>Invalid link</h1></body></html>", 400)

  const now = new Date()
  await db
    .update(schema.contacts)
    .set({ consentStatus: "subscribed", consentedAt: now, updatedAt: now })
    .where(eq(schema.contacts.id, contactId))

  return c.html(
    "<html><body style='font-family:sans-serif;padding:40px'><h1>Confirmed</h1><p>You are now subscribed.</p></body></html>",
  )
})

export { confirmRoute }
export default subscribe
