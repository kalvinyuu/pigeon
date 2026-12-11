import { Hono } from "hono"
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId } from "../lib/auth.js"
import { syncHotLeads } from "../lib/leads-sync.js"

const leads = new Hono()

leads.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)

  const q = (c.req.query("q") || "").trim()
  const limit = Math.min(parseInt(c.req.query("limit") || "200") || 200, 500)

  const conditions: SQL[] = [eq(schema.leads.userId, userId)]
  if (q) {
    const pattern = `%${q}%`
    const match = or(
      ilike(schema.leads.name, pattern),
      ilike(schema.leads.email, pattern),
      ilike(schema.leads.companyName, pattern),
      ilike(schema.leads.whyHot, pattern),
    )
    if (match) conditions.push(match)
  }

  const rows = await db
    .select()
    .from(schema.leads)
    .where(and(...conditions))
    .orderBy(sql`${schema.leads.becameHotAt} DESC NULLS LAST`, desc(schema.leads.updatedAt))
    .limit(limit)

  return c.json({ leads: rows })
})

// Manual run for the UI button; the same function backs the 10-minute cron.
leads.post("/sync", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const result = await syncHotLeads(userId)
  if (result.error) return c.json(result, 502)
  return c.json(result)
})

export default leads
