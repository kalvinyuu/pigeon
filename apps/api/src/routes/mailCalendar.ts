import { Hono } from "hono"
import { and, asc, eq, gte, lte, type SQL } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"

const calendar = new Hono()

// Synced JMAP calendar events, read-only in pigeon. Writes stay in Stalwart
// (or whatever client the user already uses) until the UI grows an editor.
calendar.get("/events", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const conditions: SQL[] = [
    eq(schema.emailAccounts.userId, userId),
    tenantFilter(schema.mailEvents.tenantId, tenantId),
  ]
  const from = c.req.query("from")
  const to = c.req.query("to")
  if (from) conditions.push(gte(schema.mailEvents.startTime, new Date(from)))
  if (to) conditions.push(lte(schema.mailEvents.startTime, new Date(to)))

  const rows = await db
    .select({
      id: schema.mailEvents.id,
      accountId: schema.mailEvents.accountId,
      title: schema.mailEvents.title,
      description: schema.mailEvents.description,
      startTime: schema.mailEvents.startTime,
      endTime: schema.mailEvents.endTime,
      allDay: schema.mailEvents.allDay,
      timezone: schema.mailEvents.timezone,
      location: schema.mailEvents.location,
      calendarName: schema.mailCalendars.name,
      color: schema.mailCalendars.color,
    })
    .from(schema.mailEvents)
    .innerJoin(schema.emailAccounts, eq(schema.mailEvents.accountId, schema.emailAccounts.id))
    .leftJoin(schema.mailCalendars, eq(schema.mailEvents.calendarId, schema.mailCalendars.id))
    .where(and(...conditions))
    .orderBy(asc(schema.mailEvents.startTime))

  return c.json({ events: rows })
})

calendar.get("/calendars", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const rows = await db
    .select({
      id: schema.mailCalendars.id,
      accountId: schema.mailCalendars.accountId,
      name: schema.mailCalendars.name,
      color: schema.mailCalendars.color,
      isDefault: schema.mailCalendars.isDefault,
    })
    .from(schema.mailCalendars)
    .innerJoin(schema.emailAccounts, eq(schema.mailCalendars.accountId, schema.emailAccounts.id))
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.mailCalendars.tenantId, tenantId),
      ),
    )

  return c.json({ calendars: rows })
})

export default calendar
