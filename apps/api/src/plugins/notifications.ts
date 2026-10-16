import { eq } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { sendEmail } from "../lib/ses.js"
import { hookBus } from "./hooks.js"

const FROM = process.env.AGENT_NOTIFY_FROM || ""

export function notificationSubject(kind: "approval" | "idle" | "error", title: string): string {
  if (kind === "approval") return `Agent needs approval: ${title}`
  if (kind === "error") return `Agent failed: ${title}`
  return `Agent finished: ${title}`
}

export function notificationBody(
  kind: "approval" | "idle" | "error",
  title: string,
  sessionId: number,
): string {
  if (kind === "approval")
    return `Session "${title}" (#${sessionId}) is waiting for your approval. Open Pigeon to review.`
  if (kind === "error") return `Session "${title}" (#${sessionId}) failed. Open Pigeon for details.`
  return `Session "${title}" (#${sessionId}) finished. Open Pigeon to review the diff.`
}

async function notify(sessionId: number, kind: "approval" | "idle" | "error"): Promise<void> {
  const session = (
    await db
      .select()
      .from(schema.agentSessions)
      .where(eq(schema.agentSessions.id, sessionId))
      .limit(1)
  )[0]
  if (!session) return

  const accounts = await db
    .select({ email: schema.emailAccounts.email })
    .from(schema.emailAccounts)
    .where(eq(schema.emailAccounts.tenantId, session.tenantId))
    .limit(1)

  let to = ""
  if (session.userId) {
    const u = await db
      .select({ email: schema.user.email })
      .from(schema.user)
      .where(eq(schema.user.id, session.userId))
      .limit(1)
    to = u[0]?.email ?? ""
  }
  if (!to) to = accounts[0]?.email ?? ""
  const from = FROM || accounts[0]?.email || ""
  if (!to || !from) return

  const subject = notificationSubject(kind, session.title)

  if (process.env.AGENT_NOTIFY_DRY_RUN) {
    console.log(`[pigeon/notify] would email ${to} — ${subject}`)
    return
  }
  await sendEmail({
    from,
    to: [to],
    subject,
    text: notificationBody(kind, session.title, sessionId),
  })
}

hookBus.on("agent.approval.needed", async (payload: any) => {
  try {
    await notify(payload.sessionId, "approval")
  } catch (err) {
    console.error("[pigeon/notify] approval notification failed:", err)
  }
})

hookBus.on("agent.session.idle", async (payload: any) => {
  try {
    await notify(payload.sessionId, payload.status === "error" ? "error" : "idle")
  } catch (err) {
    console.error("[pigeon/notify] idle notification failed:", err)
  }
})

/** shopG41 staged a store action (no agent session) — notify the tenant owner. */
async function notifyTenant(tenantId: number, subject: string, text: string): Promise<void> {
  const accounts = await db
    .select({ email: schema.emailAccounts.email })
    .from(schema.emailAccounts)
    .where(eq(schema.emailAccounts.tenantId, tenantId))
    .limit(1)

  const owners = await db
    .select({ email: schema.user.email })
    .from(schema.tenants)
    .innerJoin(schema.user, eq(schema.user.id, schema.tenants.userId))
    .where(eq(schema.tenants.id, tenantId))
    .limit(1)

  const to = owners[0]?.email ?? accounts[0]?.email ?? ""
  const from = FROM || accounts[0]?.email || ""
  if (!to || !from) return

  if (process.env.AGENT_NOTIFY_DRY_RUN) {
    console.log(`[pigeon/notify] would email ${to} — ${subject}`)
    return
  }
  await sendEmail({ from, to: [to], subject, text })
}

hookBus.on("shopg41.approval.needed", async (payload: any) => {
  try {
    await notifyTenant(
      payload.tenantId,
      `Store action needs approval: ${payload.title}`,
      `shopG41 staged: ${payload.title}. Open Pigeon to approve.`,
    )
  } catch (err) {
    console.error("[pigeon/notify] shopg41 approval notification failed:", err)
  }
})
