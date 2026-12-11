// Pulls mail, calendars and contacts from a Stalwart (or any JMAP) account into
// pigeon's Postgres/R2 cache. Runs from the Worker cron.
//
// Neon may scale to zero after 5 idle minutes, so this path must not poll the
// database: the sync state lives in KV, every JMAP `*/changes` call is made
// first, and Postgres is only opened when something actually changed. Every
// write is idempotent, so a lost KV token costs a re-read, never a duplicate.

import { and, eq, inArray } from "drizzle-orm"
import { schema, withTenant } from "@shopg41/db"
import { db } from "../auth/index.js"
import {
  CALENDARS,
  CONTACTS,
  MAIL,
  accountIdFor,
  getSession,
  jmapChanges,
  jmapDownload,
  jmapGet,
  jmapQuery,
  type JmapConnection,
  type JmapSession,
} from "./jmap.js"
import { unseal } from "./seal.js"
import { ingestRawEmail } from "./ingest.js"
import { bodyKey, deleteObjects } from "./storage.js"
import {
  getJmapState,
  listJmapAccounts,
  saveJmapState,
  type JmapAccountEntry,
  type JmapSyncState,
} from "./sync-store.js"

const BACKFILL_EMAILS = 1000
const BACKFILL_PAGE = 50
const BACKFILL_EVENTS = 1000
const GET_CHUNK = 50

const EMAIL_PROPS = [
  "messageId",
  "from",
  "to",
  "cc",
  "bcc",
  "replyTo",
  "subject",
  "preview",
  "receivedAt",
  "size",
  "keywords",
  "mailboxIds",
  "blobId",
  "threadId",
]

const ROLE_FOLDER: Record<string, { name: string; order: number }> = {
  inbox: { name: "Inbox", order: 1 },
  sent: { name: "Sent", order: 2 },
  drafts: { name: "Drafts", order: 3 },
  trash: { name: "Trash", order: 4 },
  junk: { name: "Junk", order: 5 },
  archive: { name: "Archive", order: 6 },
}

const ROLE_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(ROLE_FOLDER).map(([role, value]) => [value.name.toLowerCase(), role]),
)

// A connected mailbox, in the shape the ingest path needs. Deliberately not the
// full DB row: reading that row every minute would keep Neon awake.
interface SyncAccount {
  id: string
  email: string
  tenantId: number | null
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

function scoped<T>(tenantId: number | null, fn: () => Promise<T>): Promise<T> {
  return tenantId == null ? fn() : withTenant(tenantId, fn)
}

function isCannotCalculate(err: unknown): boolean {
  return (err as { type?: string })?.type === "cannotCalculateChanges"
}

function isUnavailable(err: unknown): boolean {
  const type = (err as { type?: string })?.type
  return (
    type === "no_account" ||
    type === "unknownMethod" ||
    type === "unsupported" ||
    type === "forbidden" ||
    type === "accountNotFound"
  )
}

async function typeState(
  session: JmapSession,
  conn: JmapConnection,
  capability: string,
  type: string,
  accountId: string,
): Promise<string> {
  const { state } = await jmapGet(session, conn, capability, type, accountId, [], [])
  return state
}

interface FolderMaps {
  folderByJmap: Map<string, string>
  roleByJmap: Map<string, string>
}

async function loadFolderMaps(account: SyncAccount): Promise<FolderMaps> {
  const rows = await scoped(account.tenantId, () =>
    db
      .select({
        id: schema.folders.id,
        jmapMailboxId: schema.folders.jmapMailboxId,
        name: schema.folders.name,
      })
      .from(schema.folders)
      .where(eq(schema.folders.accountId, account.id)),
  )
  const folderByJmap = new Map<string, string>()
  const roleByJmap = new Map<string, string>()
  for (const row of rows) {
    if (!row.jmapMailboxId) continue
    folderByJmap.set(row.jmapMailboxId, row.id)
    const role = ROLE_BY_NAME[row.name.toLowerCase()]
    if (role) roleByJmap.set(row.jmapMailboxId, role)
  }
  return { folderByJmap, roleByJmap }
}

// ---------------------------------------------------------------------------
// Mail
// ---------------------------------------------------------------------------

async function reconcileMailboxes(account: SyncAccount, mailboxes: any[]): Promise<FolderMaps> {
  const folderByJmap = new Map<string, string>()
  const roleByJmap = new Map<string, string>()

  for (const mailbox of mailboxes) {
    if (!mailbox?.id) continue
    const role = typeof mailbox.role === "string" ? mailbox.role : null
    const mapped = role ? ROLE_FOLDER[role] : undefined
    const name = mapped?.name ?? mailbox.name ?? "Mailbox"
    if (role) roleByJmap.set(mailbox.id, role)

    const existing = await scoped(account.tenantId, () =>
      db
        .select({
          id: schema.folders.id,
          messageCount: schema.folders.messageCount,
          unreadCount: schema.folders.unreadCount,
        })
        .from(schema.folders)
        .where(
          and(
            eq(schema.folders.accountId, account.id),
            eq(schema.folders.jmapMailboxId, mailbox.id),
          ),
        )
        .limit(1),
    )
    let folderId = existing[0]?.id

    if (!folderId) {
      const byName = await scoped(account.tenantId, () =>
        db
          .select({
            id: schema.folders.id,
            messageCount: schema.folders.messageCount,
            unreadCount: schema.folders.unreadCount,
          })
          .from(schema.folders)
          .where(and(eq(schema.folders.accountId, account.id), eq(schema.folders.name, name)))
          .limit(1),
      )
      folderId = byName[0]?.id
    }

    const total = mailbox.totalEmails ?? 0
    const unread = mailbox.unreadEmails ?? 0

    if (folderId) {
      await scoped(account.tenantId, () =>
        db
          .update(schema.folders)
          .set({
            jmapMailboxId: mailbox.id,
            messageCount: total,
            unreadCount: unread,
            updatedAt: new Date(),
          })
          .where(eq(schema.folders.id, folderId!)),
      )
    } else {
      folderId = crypto.randomUUID()
      await scoped(account.tenantId, () =>
        db.insert(schema.folders).values({
          id: folderId!,
          accountId: account.id,
          name,
          jmapMailboxId: mailbox.id,
          syncUid: mapped?.order ?? 100 + folderByJmap.size,
          messageCount: total,
          unreadCount: unread,
          tenantId: account.tenantId,
        }),
      )
    }
    folderByJmap.set(mailbox.id, folderId)
  }

  return { folderByJmap, roleByJmap }
}

function chooseFolder(
  mailboxIds: Record<string, boolean> | undefined,
  folderByJmap: Map<string, string>,
  roleByJmap: Map<string, string>,
): { folderId: string | null; role: string | null } {
  const ids = Object.keys(mailboxIds ?? {})
  for (const role of ["inbox", "sent", "drafts", "archive", "junk", "trash"]) {
    const match = ids.find((id) => roleByJmap.get(id) === role)
    if (match && folderByJmap.get(match)) {
      return { folderId: folderByJmap.get(match)!, role }
    }
  }
  for (const id of ids) {
    const folderId = folderByJmap.get(id)
    if (folderId) return { folderId, role: roleByJmap.get(id) ?? null }
  }
  return { folderId: null, role: null }
}

async function ingestEmailIds(
  account: SyncAccount,
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  ids: string[],
  maps: FolderMaps,
): Promise<void> {
  for (const batch of chunk([...new Set(ids)], GET_CHUNK)) {
    const { list } = await jmapGet(session, conn, MAIL, "Email", accountId, batch, EMAIL_PROPS)
    for (const email of list) {
      if (!email?.id || !email.blobId) continue
      const raw = await jmapDownload(session, conn, accountId, email.blobId, "message.eml")
      const chosen = chooseFolder(email.mailboxIds, maps.folderByJmap, maps.roleByJmap)
      await scoped(account.tenantId, () =>
        ingestRawEmail({
          account,
          raw,
          jmapEmailId: email.id,
          threadId: email.threadId ?? null,
          mailboxFolderId: chosen.folderId,
          keywords: email.keywords ?? {},
          receivedAt: email.receivedAt ?? null,
          preview: email.preview ?? null,
          size: email.size ?? null,
        }),
      )
    }
  }
}

async function updateEmailFlags(
  account: SyncAccount,
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  ids: string[],
  maps: FolderMaps,
): Promise<string[]> {
  const missing: string[] = []
  for (const batch of chunk([...new Set(ids)], GET_CHUNK)) {
    const { list } = await jmapGet(session, conn, MAIL, "Email", accountId, batch, [
      "keywords",
      "mailboxIds",
    ])
    for (const email of list) {
      const local = await scoped(account.tenantId, () =>
        db
          .select({ id: schema.emails.id })
          .from(schema.emails)
          .where(
            and(eq(schema.emails.accountId, account.id), eq(schema.emails.jmapEmailId, email.id)),
          )
          .limit(1),
      )
      if (!local[0]) {
        missing.push(email.id)
        continue
      }
      const chosen = chooseFolder(email.mailboxIds, maps.folderByJmap, maps.roleByJmap)
      const keywords = email.keywords ?? {}
      await scoped(account.tenantId, () =>
        db
          .update(schema.emails)
          .set({
            folderId: chosen.folderId,
            isRead: Boolean(keywords.$seen),
            isStarred: Boolean(keywords.$flagged),
            isDraft: Boolean(keywords.$draft) || chosen.role === "drafts",
            isDeleted: Boolean(keywords.$deleted) || chosen.role === "trash",
          })
          .where(eq(schema.emails.id, local[0]!.id)),
      )
    }
  }
  return missing
}

async function destroyEmails(account: SyncAccount, ids: string[]): Promise<void> {
  if (!ids.length) return
  for (const batch of chunk(ids, GET_CHUNK)) {
    const rows = await scoped(account.tenantId, () =>
      db
        .select({ id: schema.emails.id, r2Key: schema.emails.r2Key })
        .from(schema.emails)
        .where(
          and(eq(schema.emails.accountId, account.id), inArray(schema.emails.jmapEmailId, batch)),
        ),
    )
    if (!rows.length) continue
    const atts = await scoped(account.tenantId, () =>
      db
        .select({ r2Key: schema.attachments.r2Key })
        .from(schema.attachments)
        .where(
          inArray(
            schema.attachments.emailId,
            rows.map((r) => r.id),
          ),
        ),
    )
    await deleteObjects([
      ...rows.map((r) => r.r2Key),
      ...rows.map((r) => bodyKey(r.r2Key)),
      ...atts.map((a) => a.r2Key),
    ])
    await scoped(account.tenantId, () =>
      db.delete(schema.emails).where(
        inArray(
          schema.emails.id,
          rows.map((r) => r.id),
        ),
      ),
    )
  }
}

async function syncMail(
  account: SyncAccount,
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  state: JmapSyncState,
): Promise<boolean> {
  let touched = false
  let maps: FolderMaps | null = null

  let mailboxState = state.mailboxState
  let reloadMailboxes = !mailboxState
  if (mailboxState) {
    try {
      const changes = await jmapChanges(session, conn, MAIL, "Mailbox", accountId, mailboxState)
      mailboxState = changes.newState
      if (changes.created.length || changes.updated.length || changes.destroyed.length) {
        reloadMailboxes = true
      }
    } catch (err) {
      if (!isCannotCalculate(err)) throw err
      reloadMailboxes = true
    }
  }

  if (reloadMailboxes) {
    const res = await jmapGet(session, conn, MAIL, "Mailbox", accountId, null, [
      "name",
      "role",
      "totalEmails",
      "unreadEmails",
    ])
    maps = await reconcileMailboxes(account, res.list)
    mailboxState = res.state
    touched = true
  }
  state.mailboxState = mailboxState

  if (!state.emailState) {
    if (!maps) maps = await loadFolderMaps(account)
    const position = state.backfillPosition ?? 0
    const { ids } = await jmapQuery(
      session,
      conn,
      MAIL,
      "Email",
      accountId,
      null,
      [{ property: "receivedAt", isAscending: false }],
      BACKFILL_PAGE,
      position,
    )
    await ingestEmailIds(account, session, conn, accountId, ids, maps)
    // A cron invocation has a hard time budget; page the backfill so a large
    // mailbox cannot be cut off halfway through one tick.
    if (ids.length === BACKFILL_PAGE && position + BACKFILL_PAGE < BACKFILL_EMAILS) {
      state.backfillPosition = position + BACKFILL_PAGE
      return true
    }
    state.emailState = await typeState(session, conn, MAIL, "Email", accountId)
    delete state.backfillPosition
    return true
  }

  try {
    const changes = await jmapChanges(session, conn, MAIL, "Email", accountId, state.emailState)
    const changed = changes.created.length + changes.updated.length + changes.destroyed.length
    if (changed) {
      if (!maps) maps = await loadFolderMaps(account)
      if (changes.created.length) {
        await ingestEmailIds(account, session, conn, accountId, changes.created, maps)
      }
      if (changes.updated.length) {
        const missing = await updateEmailFlags(
          account,
          session,
          conn,
          accountId,
          changes.updated,
          maps,
        )
        if (missing.length) await ingestEmailIds(account, session, conn, accountId, missing, maps)
      }
      if (changes.destroyed.length) await destroyEmails(account, changes.destroyed)
      touched = true
    }
    state.emailState = changes.newState
  } catch (err) {
    if (!isCannotCalculate(err)) throw err
    delete state.emailState
    return syncMail(account, session, conn, accountId, state)
  }
  return touched
}

// ---------------------------------------------------------------------------
// Calendars
// ---------------------------------------------------------------------------

function tzOffsetMs(date: Date, timeZone: string): number {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(date)
        .map((p) => [p.type, p.value]),
    ) as Record<string, string>
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      parts.hour === "24" ? 0 : Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    )
    return asUtc - date.getTime()
  } catch {
    return 0
  }
}

function zonedToUtc(local: string, timeZone: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(local)) return new Date(`${local}T00:00:00Z`)
  const asUtc = new Date(`${local.replace(/Z$/, "")}Z`)
  if (Number.isNaN(asUtc.getTime())) return asUtc
  return new Date(asUtc.getTime() - tzOffsetMs(asUtc, timeZone))
}

function durationMs(duration: string | undefined, allDay: boolean): number {
  const fallback = allDay ? 86_400_000 : 3_600_000
  if (!duration) return fallback
  const match = duration.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!match) return fallback
  const [, d, h, m, s] = match
  const ms =
    (Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3_600 + Number(m ?? 0) * 60 + Number(s ?? 0)) * 1000
  return ms || fallback
}

function mapEvent(event: any, calendarIdByJmap: Map<string, string>) {
  const timezone = typeof event.timeZone === "string" ? event.timeZone : "UTC"
  const allDay = event.showWithoutTime === true
  const start =
    typeof event.start === "string"
      ? allDay
        ? new Date(`${event.start.slice(0, 10)}T00:00:00Z`)
        : zonedToUtc(event.start, timezone)
      : null
  const end = start ? new Date(start.getTime() + durationMs(event.duration, allDay)) : null
  const location = event.locations ? Object.values(event.locations)[0] : null
  const calendarJmapId = event.calendarIds ? Object.keys(event.calendarIds)[0] : null
  return {
    calendarId: calendarJmapId ? (calendarIdByJmap.get(calendarJmapId) ?? null) : null,
    uid: event.uid ?? null,
    title: event.title ?? null,
    description: event.description ?? null,
    startTime: start,
    endTime: end,
    allDay,
    timezone,
    location: (location as { name?: string } | null)?.name ?? null,
  }
}

async function upsertCalendar(account: SyncAccount, calendar: any): Promise<string> {
  const existing = await scoped(account.tenantId, () =>
    db
      .select({ id: schema.mailCalendars.id })
      .from(schema.mailCalendars)
      .where(
        and(
          eq(schema.mailCalendars.accountId, account.id),
          eq(schema.mailCalendars.jmapCalendarId, calendar.id),
        ),
      )
      .limit(1),
  )
  const values = {
    name: calendar.name ?? "Calendar",
    color: calendar.color ?? null,
    isDefault: Boolean(calendar.isDefault),
    updatedAt: new Date(),
  }
  if (existing[0]) {
    await scoped(account.tenantId, () =>
      db
        .update(schema.mailCalendars)
        .set(values)
        .where(eq(schema.mailCalendars.id, existing[0]!.id)),
    )
    return existing[0].id
  }
  const id = crypto.randomUUID()
  await scoped(account.tenantId, () =>
    db.insert(schema.mailCalendars).values({
      id,
      accountId: account.id,
      jmapCalendarId: calendar.id,
      tenantId: account.tenantId,
      ...values,
    }),
  )
  return id
}

async function loadCalendarMap(account: SyncAccount): Promise<Map<string, string>> {
  const rows = await scoped(account.tenantId, () =>
    db
      .select({
        id: schema.mailCalendars.id,
        jmapCalendarId: schema.mailCalendars.jmapCalendarId,
      })
      .from(schema.mailCalendars)
      .where(eq(schema.mailCalendars.accountId, account.id)),
  )
  return new Map(rows.map((r) => [r.jmapCalendarId, r.id]))
}

async function syncCalendarEvents(
  account: SyncAccount,
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  calendarIdByJmap: Map<string, string>,
  ids: string[],
): Promise<void> {
  for (const batch of chunk([...new Set(ids)], GET_CHUNK)) {
    const { list } = await jmapGet(session, conn, CALENDARS, "CalendarEvent", accountId, batch)
    for (const event of list) {
      if (!event?.id) continue
      const mapped = mapEvent(event, calendarIdByJmap)
      const existing = await scoped(account.tenantId, () =>
        db
          .select({ id: schema.mailEvents.id })
          .from(schema.mailEvents)
          .where(
            and(
              eq(schema.mailEvents.accountId, account.id),
              eq(schema.mailEvents.jmapEventId, event.id),
            ),
          )
          .limit(1),
      )
      if (existing[0]) {
        await scoped(account.tenantId, () =>
          db
            .update(schema.mailEvents)
            .set({ ...mapped, updatedAt: new Date() })
            .where(eq(schema.mailEvents.id, existing[0]!.id)),
        )
      } else {
        await scoped(account.tenantId, () =>
          db.insert(schema.mailEvents).values({
            id: crypto.randomUUID(),
            accountId: account.id,
            jmapEventId: event.id,
            ...mapped,
            tenantId: account.tenantId,
          }),
        )
      }
    }
  }
}

async function syncCalendars(
  account: SyncAccount,
  session: JmapSession,
  conn: JmapConnection,
  state: JmapSyncState,
): Promise<boolean> {
  const accountId = accountIdFor(session, CALENDARS)
  let touched = false

  let calendarState = state.calendarState
  let reloadCalendars = !calendarState
  if (calendarState) {
    try {
      const changes = await jmapChanges(
        session,
        conn,
        CALENDARS,
        "Calendar",
        accountId,
        calendarState,
      )
      calendarState = changes.newState
      if (changes.created.length || changes.updated.length || changes.destroyed.length) {
        reloadCalendars = true
      }
    } catch (err) {
      if (!isCannotCalculate(err)) throw err
      reloadCalendars = true
    }
  }
  if (reloadCalendars) {
    const { list, state: newState } = await jmapGet(
      session,
      conn,
      CALENDARS,
      "Calendar",
      accountId,
      null,
    )
    for (const calendar of list) if (calendar?.id) await upsertCalendar(account, calendar)
    calendarState = newState
    touched = true
  }
  state.calendarState = calendarState

  if (!state.calendarEventState) {
    const calendarIdByJmap = await loadCalendarMap(account)
    const { ids } = await jmapQuery(
      session,
      conn,
      CALENDARS,
      "CalendarEvent",
      accountId,
      null,
      null,
      BACKFILL_EVENTS,
    )
    await syncCalendarEvents(account, session, conn, accountId, calendarIdByJmap, ids)
    state.calendarEventState = await typeState(session, conn, CALENDARS, "CalendarEvent", accountId)
    return true
  }

  try {
    const changes = await jmapChanges(
      session,
      conn,
      CALENDARS,
      "CalendarEvent",
      accountId,
      state.calendarEventState,
    )
    if (changes.created.length || changes.updated.length) {
      const calendarIdByJmap = await loadCalendarMap(account)
      await syncCalendarEvents(account, session, conn, accountId, calendarIdByJmap, [
        ...changes.created,
        ...changes.updated,
      ])
    }
    if (changes.destroyed.length) {
      await scoped(account.tenantId, () =>
        db
          .delete(schema.mailEvents)
          .where(
            and(
              eq(schema.mailEvents.accountId, account.id),
              inArray(schema.mailEvents.jmapEventId, changes.destroyed),
            ),
          ),
      )
    }
    state.calendarEventState = changes.newState
    touched =
      touched ||
      Boolean(changes.created.length || changes.updated.length || changes.destroyed.length)
  } catch (err) {
    if (!isCannotCalculate(err)) throw err
    delete state.calendarEventState
    return syncCalendars(account, session, conn, state)
  }
  return touched
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

function cardName(card: any): string | null {
  if (typeof card.name?.full === "string" && card.name.full) return card.name.full
  const components = Array.isArray(card.name?.components) ? card.name.components : []
  const name = components
    .map((c: any) => (typeof c?.value === "string" ? c.value : ""))
    .filter(Boolean)
    .join(" ")
    .trim()
  return name || null
}

function cardEmails(card: any): { address: string; label?: string | null }[] {
  return Object.values(card.emails ?? {})
    .map((e: any) => ({
      address: typeof e?.address === "string" ? e.address : "",
      label: typeof e?.label === "string" ? e.label : null,
    }))
    .filter((e) => e.address)
}

function cardPhones(card: any): { number: string; label?: string | null }[] {
  return Object.values(card.phones ?? {})
    .map((p: any) => ({
      number: typeof p?.number === "string" ? p.number : "",
      label: typeof p?.label === "string" ? p.label : null,
    }))
    .filter((p) => p.number)
}

async function upsertCard(account: SyncAccount, card: any): Promise<void> {
  const org = card.organizations ? Object.values(card.organizations)[0] : null
  const note = card.notes ? Object.values(card.notes)[0] : null
  const values = {
    name: cardName(card),
    emails: cardEmails(card),
    phones: cardPhones(card),
    organization: (org as { name?: string } | null)?.name ?? null,
    notes: (note as { note?: string } | null)?.note ?? null,
    updatedAt: new Date(),
  }
  const existing = await scoped(account.tenantId, () =>
    db
      .select({ id: schema.mailContacts.id })
      .from(schema.mailContacts)
      .where(
        and(
          eq(schema.mailContacts.accountId, account.id),
          eq(schema.mailContacts.jmapCardId, card.id),
        ),
      )
      .limit(1),
  )
  if (existing[0]) {
    await scoped(account.tenantId, () =>
      db.update(schema.mailContacts).set(values).where(eq(schema.mailContacts.id, existing[0]!.id)),
    )
    return
  }
  await scoped(account.tenantId, () =>
    db.insert(schema.mailContacts).values({
      id: crypto.randomUUID(),
      accountId: account.id,
      jmapCardId: card.id,
      tenantId: account.tenantId,
      ...values,
    }),
  )
}

async function syncContacts(
  account: SyncAccount,
  session: JmapSession,
  conn: JmapConnection,
  state: JmapSyncState,
): Promise<boolean> {
  const accountId = accountIdFor(session, CONTACTS)

  if (!state.contactCardState) {
    const { list, state: newState } = await jmapGet(
      session,
      conn,
      CONTACTS,
      "ContactCard",
      accountId,
      null,
    )
    for (const card of list) if (card?.id) await upsertCard(account, card)
    state.contactCardState = newState
    return true
  }

  try {
    const changes = await jmapChanges(
      session,
      conn,
      CONTACTS,
      "ContactCard",
      accountId,
      state.contactCardState,
    )
    if (changes.created.length || changes.updated.length) {
      for (const batch of chunk([...changes.created, ...changes.updated], GET_CHUNK)) {
        const { list } = await jmapGet(session, conn, CONTACTS, "ContactCard", accountId, batch)
        for (const card of list) if (card?.id) await upsertCard(account, card)
      }
    }
    if (changes.destroyed.length) {
      await scoped(account.tenantId, () =>
        db
          .delete(schema.mailContacts)
          .where(
            and(
              eq(schema.mailContacts.accountId, account.id),
              inArray(schema.mailContacts.jmapCardId, changes.destroyed),
            ),
          ),
      )
    }
    state.contactCardState = changes.newState
    return Boolean(changes.created.length || changes.updated.length || changes.destroyed.length)
  } catch (err) {
    if (!isCannotCalculate(err)) throw err
    delete state.contactCardState
    return syncContacts(account, session, conn, state)
  }
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

export interface AccountSyncResult {
  accountId: string
  touched: boolean
  error?: string
}

export async function syncJmapAccount(entry: JmapAccountEntry): Promise<AccountSyncResult> {
  const account: SyncAccount = {
    id: entry.accountId,
    email: entry.email,
    tenantId: entry.tenantId ?? null,
  }
  const state = await getJmapState(entry.accountId)
  const stateBefore = JSON.stringify(state)
  const conn: JmapConnection = {
    url: entry.url,
    username: entry.username,
    password: await unseal(entry.passwordEnc),
  }
  const session = await getSession(conn)

  let touched = await syncMail(account, session, conn, accountIdFor(session, MAIL), state)

  try {
    touched = (await syncCalendars(account, session, conn, state)) || touched
  } catch (err) {
    if (!isUnavailable(err)) throw err
  }

  try {
    touched = (await syncContacts(account, session, conn, state)) || touched
  } catch (err) {
    if (!isUnavailable(err)) throw err
  }

  // Only persist when a sync token actually moved. saveJmapState used to run
  // every minute per account regardless, which is what blew the free KV write
  // quota; an idle account now writes nothing.
  if (touched) {
    state.lastSyncAt = new Date().toISOString()
    if (JSON.stringify(state) !== stateBefore) await saveJmapState(entry.accountId, state)
  }

  if (touched) {
    await scoped(account.tenantId, () =>
      db
        .update(schema.emailAccounts)
        .set({ jmapAccountId: accountIdFor(session, MAIL), jmapSyncedAt: new Date() })
        .where(eq(schema.emailAccounts.id, entry.accountId)),
    )
  }

  return { accountId: entry.accountId, touched }
}

export async function syncAllJmapAccounts(): Promise<AccountSyncResult[]> {
  const accounts = await listJmapAccounts()
  const results: AccountSyncResult[] = []
  for (const entry of accounts) {
    try {
      results.push(await syncJmapAccount(entry))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[jmap] ${entry.email} sync failed:`, message)
      results.push({ accountId: entry.accountId, touched: false, error: message })
    }
  }
  return results
}
