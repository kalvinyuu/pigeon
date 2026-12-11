// Writes from pigeon back to Stalwart. Reads and flags are two-way: without
// these, the next JMAP sync would undo every read/star/delete made in the UI.

import { schema } from "@shopg41/db"
import {
  MAIL,
  accountIdFor,
  getSession,
  jmapDestroy,
  jmapEmailSet,
  jmapGet,
  jmapImportEmail,
  type JmapConnection,
  type JmapSession,
} from "./jmap.js"
import { unseal } from "./seal.js"

type Account = typeof schema.emailAccounts.$inferSelect

interface Context {
  session: JmapSession
  conn: JmapConnection
  accountId: string
}

async function contextFor(account: Account): Promise<Context | null> {
  if (!account.jmapPasswordEnc) return null
  const conn: JmapConnection = {
    url: account.jmapUrl || process.env.JMAP_URL || "https://mail.shopg41.com",
    username: account.jmapUsername || account.email,
    password: await unseal(account.jmapPasswordEnc),
  }
  const session = await getSession(conn)
  return { session, conn, accountId: accountIdFor(session, MAIL) }
}

async function mailboxIdByRole(ctx: Context, role: string): Promise<string | null> {
  const { list } = await jmapGet(ctx.session, ctx.conn, MAIL, "Mailbox", ctx.accountId, null, [
    "role",
  ])
  return list.find((mailbox) => mailbox.role === role)?.id ?? null
}

// External mail leaves through SES, so Stalwart only sees a copy. Importing the
// same raw message keeps the Sent folder identical on every client.
export async function appendToSent(account: Account, raw: string): Promise<string | null> {
  try {
    const ctx = await contextFor(account)
    if (!ctx) return null
    const sent = await mailboxIdByRole(ctx, "sent")
    if (!sent) return null
    const result = await jmapImportEmail(ctx.session, ctx.conn, ctx.accountId, raw, sent)
    return result.id
  } catch (err) {
    console.error("[jmap] could not append to Sent:", err instanceof Error ? err.message : err)
    return null
  }
}

export async function setJmapKeywords(
  account: Account,
  jmapEmailId: string,
  update: { isRead?: boolean; isStarred?: boolean },
): Promise<void> {
  const ctx = await contextFor(account)
  if (!ctx) return
  const patch: Record<string, boolean> = {}
  if (typeof update.isRead === "boolean") patch["keywords/$seen"] = update.isRead
  if (typeof update.isStarred === "boolean") patch["keywords/$flagged"] = update.isStarred
  if (!Object.keys(patch).length) return
  await jmapEmailSet(ctx.session, ctx.conn, ctx.accountId, jmapEmailId, patch)
}

export async function moveJmapEmail(
  account: Account,
  jmapEmailId: string,
  role: "inbox" | "trash" | "junk" | "archive" | "drafts" | "sent",
): Promise<void> {
  const ctx = await contextFor(account)
  if (!ctx) return
  const mailboxId = await mailboxIdByRole(ctx, role)
  if (!mailboxId) return
  await jmapEmailSet(ctx.session, ctx.conn, ctx.accountId, jmapEmailId, {
    mailboxIds: { [mailboxId]: true },
  })
}

export async function moveJmapEmailToMailbox(
  account: Account,
  jmapEmailId: string,
  jmapMailboxId: string,
): Promise<void> {
  const ctx = await contextFor(account)
  if (!ctx) return
  await jmapEmailSet(ctx.session, ctx.conn, ctx.accountId, jmapEmailId, {
    mailboxIds: { [jmapMailboxId]: true },
  })
}

export async function destroyJmapEmail(account: Account, jmapEmailId: string): Promise<void> {
  const ctx = await contextFor(account)
  if (!ctx) return
  await jmapDestroy(ctx.session, ctx.conn, MAIL, "Email", ctx.accountId, jmapEmailId)
}
