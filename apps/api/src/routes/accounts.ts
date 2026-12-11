import { Hono } from "hono"
import { eq, and } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"
import { deleteObjects } from "../lib/storage.js"
import { getSession } from "../lib/jmap.js"
import { syncJmapAccount } from "../lib/jmap-sync.js"
import { seal, unseal } from "../lib/seal.js"
import {
  getJmapState,
  removeJmapAccount,
  saveJmapAccount,
  type JmapAccountEntry,
} from "../lib/sync-store.js"

const accounts = new Hono()

const DEFAULT_JMAP_URL = process.env.JMAP_URL || "https://mail.shopg41.com"

// The Worker cannot resolve DNS (node:dns is unavailable), so this rejects the
// obvious internal targets by literal host instead of doing a full SSRF lookup.
// Cloudflare already refuses to fetch private address space.
function assertJmapUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error("JMAP URL must be a valid URL")
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("JMAP URL must be http(s)")
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  const blocked =
    host === "localhost" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  if (blocked) throw new Error("JMAP URL must be a public host")
  return url.origin
}

async function ownedAccount(
  id: string,
  userId: string,
  tenantId: number | null,
): Promise<typeof schema.emailAccounts.$inferSelect | null> {
  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, id),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

function publicAccount(row: typeof schema.emailAccounts.$inferSelect) {
  const { jmapPasswordEnc: _password, ...rest } = row
  return { ...rest, jmapConnected: Boolean(row.jmapPasswordEnc) }
}

accounts.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .orderBy(schema.emailAccounts.createdAt)

  return c.json({ accounts: rows.map(publicAccount) })
})

accounts.post("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)

  const { email, domain, isCatchAll } = await c.req.json()

  const existing = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(eq(schema.emailAccounts.email, email))
    .limit(1)
  if (existing.length > 0) return c.json({ error: "Email already exists" }, 400)

  const id = crypto.randomUUID()
  await db.insert(schema.emailAccounts).values({
    id,
    userId,
    email,
    domain,
    isCatchAll: isCatchAll ?? false,
    tenantId,
  })

  const defaultFolders = [
    { name: "Inbox", syncUid: 1 },
    { name: "Sent", syncUid: 2 },
    { name: "Drafts", syncUid: 3 },
    { name: "Trash", syncUid: 4 },
    { name: "Junk", syncUid: 5 },
    { name: "Notes", syncUid: 6 },
  ]

  for (const folder of defaultFolders) {
    await db.insert(schema.folders).values({
      id: crypto.randomUUID(),
      accountId: id,
      name: folder.name,
      syncUid: folder.syncUid,
      uidValidity: Date.now(),
      tenantId,
    })
  }

  return c.json({ success: true, id })
})

// Manual approval. There is no domain-control check behind this: the owner of
// the mailbox confirms the address themselves. `is_verified` is advisory — the
// email worker accepts mail for any matching account row.
accounts.post("/:id/verify", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const owned = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, id),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1)
  if (owned.length === 0) return c.json({ error: "Not found" }, 404)

  await db
    .update(schema.emailAccounts)
    .set({ isVerified: true, updatedAt: new Date() })
    .where(eq(schema.emailAccounts.id, id))

  return c.json({ success: true, isVerified: true })
})

accounts.post("/:id/jmap", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const row = await ownedAccount(c.req.param("id"), userId, tenantId)
  if (!row) return c.json({ error: "Not found" }, 404)

  const body = await c.req.json().catch(() => ({}))
  const password = typeof body.password === "string" && body.password ? body.password : null
  if (!password && !row.jmapPasswordEnc) {
    return c.json({ error: "password is required" }, 400)
  }

  let url: string
  try {
    url = assertJmapUrl(String(body.url || row.jmapUrl || DEFAULT_JMAP_URL))
  } catch (err: any) {
    return c.json({ error: err.message }, 400)
  }
  const username = String(body.username || row.jmapUsername || row.email)
  const plain = password ?? (await unseal(row.jmapPasswordEnc!))

  let session
  try {
    session = await getSession({ url, username, password: plain })
  } catch (err: any) {
    return c.json({ error: err.message || "Could not connect to the mail server" }, 400)
  }

  const passwordEnc = password ? await seal(password) : row.jmapPasswordEnc!
  await db
    .update(schema.emailAccounts)
    .set({
      jmapUrl: url,
      jmapUsername: username,
      jmapPasswordEnc: passwordEnc,
      jmapAccountId: session.primaryAccounts?.["urn:ietf:params:jmap:mail"] ?? null,
      updatedAt: new Date(),
    })
    .where(eq(schema.emailAccounts.id, row.id))

  // Credentials may point at a different mailbox than before; drop the old
  // state so the next sync starts with a clean backfill.
  await removeJmapAccount(row.id)
  const entry: JmapAccountEntry = {
    accountId: row.id,
    tenantId: row.tenantId ?? null,
    email: row.email,
    url,
    username,
    passwordEnc,
  }
  await saveJmapAccount(entry)

  return c.json({
    success: true,
    jmapAccountId: session.primaryAccounts?.["urn:ietf:params:jmap:mail"] ?? null,
  })
})

accounts.delete("/:id/jmap", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const row = await ownedAccount(c.req.param("id"), userId, tenantId)
  if (!row) return c.json({ error: "Not found" }, 404)

  await db
    .update(schema.emailAccounts)
    .set({
      jmapUrl: null,
      jmapUsername: null,
      jmapPasswordEnc: null,
      jmapAccountId: null,
      jmapSyncedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.emailAccounts.id, row.id))
  await removeJmapAccount(row.id)
  return c.json({ success: true })
})

accounts.post("/:id/jmap/test", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const row = await ownedAccount(c.req.param("id"), userId, tenantId)
  if (!row) return c.json({ error: "Not found" }, 404)
  if (!row.jmapPasswordEnc) return c.json({ error: "Not connected" }, 400)

  try {
    const session = await getSession({
      url: row.jmapUrl || DEFAULT_JMAP_URL,
      username: row.jmapUsername || row.email,
      password: await unseal(row.jmapPasswordEnc),
    })
    return c.json({
      success: true,
      capabilities: Object.keys(session.capabilities ?? {}),
      mailAccountId: session.primaryAccounts?.["urn:ietf:params:jmap:mail"] ?? null,
      calendarAccountId: session.primaryAccounts?.["urn:ietf:params:jmap:calendars"] ?? null,
      contactsAccountId: session.primaryAccounts?.["urn:ietf:params:jmap:contacts"] ?? null,
    })
  } catch (err: any) {
    return c.json({ error: err.message || "Could not connect" }, 400)
  }
})

accounts.post("/:id/jmap/sync", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const row = await ownedAccount(c.req.param("id"), userId, tenantId)
  if (!row) return c.json({ error: "Not found" }, 404)
  if (!row.jmapPasswordEnc) return c.json({ error: "Not connected" }, 400)

  try {
    const result = await syncJmapAccount({
      accountId: row.id,
      tenantId: row.tenantId ?? null,
      email: row.email,
      url: row.jmapUrl || DEFAULT_JMAP_URL,
      username: row.jmapUsername || row.email,
      passwordEnc: row.jmapPasswordEnc,
    })
    return c.json(result)
  } catch (err: any) {
    return c.json({ error: err.message || "Sync failed" }, 500)
  }
})

accounts.get("/:id/jmap/state", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const row = await ownedAccount(c.req.param("id"), userId, tenantId)
  if (!row) return c.json({ error: "Not found" }, 404)
  return c.json({ state: await getJmapState(row.id) })
})

accounts.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = c.req.param("id")

  const owned = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, id),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1)
  if (owned.length === 0) return c.json({ error: "Not found" }, 404)

  const emailRows = await db
    .select({ r2Key: schema.emails.r2Key })
    .from(schema.emails)
    .where(eq(schema.emails.accountId, id))
  const attRows = await db
    .select({ r2Key: schema.attachments.r2Key })
    .from(schema.attachments)
    .innerJoin(schema.emails, eq(schema.attachments.emailId, schema.emails.id))
    .where(eq(schema.emails.accountId, id))
  const sentRows = await db
    .select({ r2Key: schema.sentEmails.r2Key })
    .from(schema.sentEmails)
    .where(eq(schema.sentEmails.accountId, id))

  const keys = [
    ...emailRows.map((r) => r.r2Key),
    ...attRows.map((r) => r.r2Key),
    ...sentRows.map((r) => r.r2Key),
  ].filter((key): key is string => Boolean(key))

  await deleteObjects(keys)
  await removeJmapAccount(id)
  await db.delete(schema.emailAccounts).where(eq(schema.emailAccounts.id, id))
  return c.json({ success: true })
})

export default accounts
