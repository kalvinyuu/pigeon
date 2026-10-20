import { Hono } from "hono"
import { eq, and } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"

const suppressions = new Hono()

suppressions.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const rows = await db
    .select()
    .from(schema.suppressions)
    .where(tenantFilter(schema.suppressions.tenantId, tenantId))
    .orderBy(schema.suppressions.createdAt)
  return c.json({ suppressions: rows })
})

suppressions.post("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const body = await c.req.json()
  const email = String(body?.email || "")
    .trim()
    .toLowerCase()
  if (!email || !email.includes("@")) return c.json({ error: "valid email is required" }, 400)
  const existing = await db
    .select({ id: schema.suppressions.id })
    .from(schema.suppressions)
    .where(
      and(
        eq(schema.suppressions.email, email),
        tenantFilter(schema.suppressions.tenantId, tenantId),
      ),
    )
    .limit(1)
  if (existing[0]) return c.json({ success: true, id: existing[0].id })
  const rows = await db
    .insert(schema.suppressions)
    .values({
      tenantId: tenantId as number,
      email,
      reason: body?.reason || "manual",
      source: body?.source || null,
    })
    .returning({ id: schema.suppressions.id })
  return c.json({ success: true, id: rows[0]?.id }, 201)
})

suppressions.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const existing = await db
    .select({ id: schema.suppressions.id })
    .from(schema.suppressions)
    .where(
      and(eq(schema.suppressions.id, id), tenantFilter(schema.suppressions.tenantId, tenantId)),
    )
    .limit(1)
  if (!existing[0]) return c.json({ error: "Not found" }, 404)
  await db.delete(schema.suppressions).where(eq(schema.suppressions.id, id))
  return c.json({ success: true })
})

export default suppressions
