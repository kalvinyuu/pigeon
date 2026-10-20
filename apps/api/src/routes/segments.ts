import { Hono } from "hono"
import { eq, and } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"
import { resolveSegmentAudience } from "../lib/segments.js"

const segments = new Hono()

segments.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const rows = await db
    .select()
    .from(schema.segments)
    .where(tenantFilter(schema.segments.tenantId, tenantId))
    .orderBy(schema.segments.name)
  return c.json({ segments: rows })
})

segments.post("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const body = await c.req.json()
  if (!body?.name?.trim()) return c.json({ error: "name is required" }, 400)
  const rows = await db
    .insert(schema.segments)
    .values({
      tenantId: tenantId as number,
      name: String(body.name).trim(),
      rules: Array.isArray(body.rules) ? body.rules : [],
    })
    .returning()
  return c.json({ segment: rows[0] }, 201)
})

segments.get("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const rows = await db
    .select()
    .from(schema.segments)
    .where(and(eq(schema.segments.id, id), tenantFilter(schema.segments.tenantId, tenantId)))
    .limit(1)
  if (!rows[0]) return c.json({ error: "Segment not found" }, 404)
  return c.json({ segment: rows[0] })
})

segments.patch("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const existing = await db
    .select()
    .from(schema.segments)
    .where(and(eq(schema.segments.id, id), tenantFilter(schema.segments.tenantId, tenantId)))
    .limit(1)
  if (!existing[0]) return c.json({ error: "Segment not found" }, 404)
  const body = await c.req.json()
  const updates: Record<string, any> = { updatedAt: new Date() }
  if (typeof body?.name === "string" && body.name.trim()) updates.name = body.name.trim()
  if (Array.isArray(body?.rules)) updates.rules = body.rules
  await db.update(schema.segments).set(updates).where(eq(schema.segments.id, id))
  const rows = await db.select().from(schema.segments).where(eq(schema.segments.id, id)).limit(1)
  return c.json({ segment: rows[0] })
})

segments.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const existing = await db
    .select({ id: schema.segments.id })
    .from(schema.segments)
    .where(and(eq(schema.segments.id, id), tenantFilter(schema.segments.tenantId, tenantId)))
    .limit(1)
  if (!existing[0]) return c.json({ error: "Segment not found" }, 404)
  await db.delete(schema.segments).where(eq(schema.segments.id, id))
  return c.json({ success: true })
})

segments.post("/:id/preview", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const rows = await db
    .select()
    .from(schema.segments)
    .where(and(eq(schema.segments.id, id), tenantFilter(schema.segments.tenantId, tenantId)))
    .limit(1)
  if (!rows[0]) return c.json({ error: "Segment not found" }, 404)
  const audience = await resolveSegmentAudience(tenantId, rows[0].rules as any)
  return c.json({ count: audience.length, sample: audience.slice(0, 20) })
})

export default segments
