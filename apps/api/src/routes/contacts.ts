import { Hono } from "hono"
import { eq, and, desc, or, ilike, type SQL } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"
import { contactEmails } from "../lib/contacts.js"

const contacts = new Hono()

const normalize = (addr: string) => (addr || "").trim().toLowerCase()

contacts.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const q = (c.req.query("q") || "").trim()
  const limit = Math.min(parseInt(c.req.query("limit") || "100") || 100, 500)
  const offset = parseInt(c.req.query("offset") || "0")

  const conditions: SQL[] = [tenantFilter(schema.contacts.tenantId, tenantId)]
  if (q) {
    const pattern = `%${q}%`
    const match = or(ilike(schema.contacts.name, pattern), ilike(schema.contacts.email, pattern))
    if (match) conditions.push(match)
  }

  const rows = await db
    .select()
    .from(schema.contacts)
    .where(and(...conditions))
    .orderBy(desc(schema.contacts.lastActivity), desc(schema.contacts.createdAt))
    .limit(limit)
    .offset(offset)

  return c.json({ contacts: rows, limit, offset })
})

contacts.get("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))

  const rows = await db
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.id, id), tenantFilter(schema.contacts.tenantId, tenantId)))
    .limit(1)
  const contact = rows[0]
  if (!contact) return c.json({ error: "Contact not found" }, 404)

  const emails = await contactEmails(contact.email, tenantId)
  return c.json({ contact, emails })
})

contacts.post("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const { email, name, consentStatus, consentSource, tags } = await c.req.json()
  const addr = normalize(email)
  if (!addr || !addr.includes("@")) return c.json({ error: "valid email is required" }, 400)

  const existing = await db
    .select({ id: schema.contacts.id })
    .from(schema.contacts)
    .where(and(eq(schema.contacts.email, addr), tenantFilter(schema.contacts.tenantId, tenantId)))
    .limit(1)
  if (existing.length > 0) return c.json({ error: "Contact already exists" }, 400)

  const inserted = await db
    .insert(schema.contacts)
    .values({
      tenantId: tenantId as number,
      email: addr,
      name: name || null,
      source: "manual",
      tags: Array.isArray(tags) ? tags : [],
      consentStatus: consentStatus || "unknown",
      consentSource: consentSource || (consentStatus ? "manual" : null),
      consentedAt: consentStatus === "subscribed" ? new Date() : null,
      lastActivity: new Date(),
    })
    .returning()
  return c.json({ success: true, contact: inserted[0] })
})

contacts.patch("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))

  const existing = await db
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.id, id), tenantFilter(schema.contacts.tenantId, tenantId)))
    .limit(1)
  if (existing.length === 0) return c.json({ error: "Contact not found" }, 404)

  const { name, consentStatus, consentSource, tags } = await c.req.json()
  const updates: Record<string, any> = { updatedAt: new Date() }
  if (name !== undefined) updates.name = name
  if (tags !== undefined) updates.tags = Array.isArray(tags) ? tags : []
  if (consentStatus !== undefined) {
    updates.consentStatus = consentStatus
    if (consentStatus === "subscribed") {
      updates.consentedAt = new Date()
      updates.unsubscribedAt = null
      updates.consentSource = consentSource || "manual"
    }
    if (consentStatus === "unsubscribed") updates.unsubscribedAt = new Date()
  }
  if (consentSource !== undefined && consentStatus === undefined)
    updates.consentSource = consentSource

  await db.update(schema.contacts).set(updates).where(eq(schema.contacts.id, id))
  const rows = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1)
  return c.json({ success: true, contact: rows[0] })
})

contacts.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))

  const existing = await db
    .select({ id: schema.contacts.id })
    .from(schema.contacts)
    .where(and(eq(schema.contacts.id, id), tenantFilter(schema.contacts.tenantId, tenantId)))
    .limit(1)
  if (existing.length === 0) return c.json({ error: "Contact not found" }, 404)

  await db.delete(schema.contacts).where(eq(schema.contacts.id, id))
  return c.json({ success: true })
})

export default contacts
