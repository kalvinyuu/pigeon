import { Hono } from "hono"
import { eq, and } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"

const events = new Hono()

events.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const rows = await db
    .select()
    .from(schema.events)
    .where(tenantFilter(schema.events.tenantId, tenantId))
  return c.json(rows)
})

events.post("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const body = await c.req.json()
  if (!body?.name?.trim()) return c.json({ error: "name is required" }, 400)
  const rows = await db
    .insert(schema.events)
    .values({
      emoji: body.emoji || null,
      name: String(body.name).trim(),
      desc: body.desc || null,
      destination: body.destination || null,
      altDestination: body.altDestination || null,
      startTime: body.startTime ? new Date(body.startTime) : null,
      endTime: body.endTime ? new Date(body.endTime) : null,
      timezone: body.timezone || "UTC",
      tenantId,
    })
    .returning()
  return c.json(rows[0], 201)
})

events.put("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const body = await c.req.json()

  const updates: Record<string, any> = {}
  if (typeof body?.emoji === "string") updates.emoji = body.emoji
  if (typeof body?.name === "string" && body.name.trim()) updates.name = body.name.trim()
  if (typeof body?.desc === "string") updates.desc = body.desc
  if (typeof body?.destination === "string") updates.destination = body.destination
  if (typeof body?.altDestination === "string") updates.altDestination = body.altDestination
  if (body?.startTime) updates.startTime = new Date(body.startTime)
  if (body?.endTime) updates.endTime = new Date(body.endTime)
  if (typeof body?.timezone === "string") updates.timezone = body.timezone
  if (Object.keys(updates).length === 0) return c.json({ error: "Nothing to update" }, 400)

  const rows = await db
    .update(schema.events)
    .set(updates)
    .where(and(eq(schema.events.id, id), tenantFilter(schema.events.tenantId, tenantId)))
    .returning()
  if (!rows[0]) return c.json({ error: "Not found" }, 404)
  return c.json(rows[0])
})

events.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  await db
    .delete(schema.events)
    .where(and(eq(schema.events.id, id), tenantFilter(schema.events.tenantId, tenantId)))
  return c.json({ success: true })
})

export default events
