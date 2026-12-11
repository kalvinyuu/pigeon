import { Hono } from "hono"
import { and, asc, eq, ilike, or, sql, type SQL } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"

const addressBook = new Hono()

// Synced JMAP ContactCards. The CRM `contacts` table stays separate: it owns
// consent, tags and campaign state, which an address book must not overwrite.
addressBook.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const q = (c.req.query("q") || "").trim()
  const limit = Math.min(parseInt(c.req.query("limit") || "200") || 200, 500)

  const conditions: SQL[] = [
    eq(schema.emailAccounts.userId, userId),
    tenantFilter(schema.mailContacts.tenantId, tenantId),
  ]
  if (q) {
    const pattern = `%${q}%`
    const match = or(
      ilike(schema.mailContacts.name, pattern),
      sql`${schema.mailContacts.emails}::text ILIKE ${pattern}`,
    )
    if (match) conditions.push(match)
  }

  const rows = await db
    .select({
      id: schema.mailContacts.id,
      accountId: schema.mailContacts.accountId,
      name: schema.mailContacts.name,
      emails: schema.mailContacts.emails,
      phones: schema.mailContacts.phones,
      organization: schema.mailContacts.organization,
      notes: schema.mailContacts.notes,
    })
    .from(schema.mailContacts)
    .innerJoin(schema.emailAccounts, eq(schema.mailContacts.accountId, schema.emailAccounts.id))
    .where(and(...conditions))
    .orderBy(asc(schema.mailContacts.name))
    .limit(limit)

  return c.json({ contacts: rows })
})

export default addressBook
