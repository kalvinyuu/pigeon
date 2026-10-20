import { Hono } from "hono"
import { eq, and, desc } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js"
import { sendRawEmail } from "../lib/ses.js"
import { buildMimeMessage } from "../lib/mime.js"
import { resolveSegmentAudience, type ResolvedContact } from "../lib/segments.js"

const campaigns = new Hono()

const APP_URL = process.env.APP_URL || "https://pigeon.shopg41.com"

function injectTracking(html: string, token: string): string {
  const openPixel = `${APP_URL}/api/track/open/${token}`
  const clickBase = `${APP_URL}/api/track/click/${token}?url=`
  let out = html.replace(/href="(https?:\/\/[^"]+)"/g, (_m, url) => {
    return `href="${clickBase}${encodeURIComponent(url)}"`
  })
  out += `<img src="${openPixel}" width="1" height="1" alt="" style="display:none" />`
  const unsubscribeUrl = `${APP_URL}/unsubscribe/${token}`
  out += `<p style="font-size:12px;color:#666;margin-top:24px"><a href="${unsubscribeUrl}">Unsubscribe</a></p>`
  return out
}

async function ownedCampaign(id: number, userId: string, tenantId: number | null) {
  const rows = await db
    .select()
    .from(schema.campaigns)
    .where(and(eq(schema.campaigns.id, id), tenantFilter(schema.campaigns.tenantId, tenantId)))
    .limit(1)
  return rows[0] ?? null
}

async function audienceForCampaign(
  campaign: any,
  tenantId: number | null,
): Promise<ResolvedContact[]> {
  let rules: any[] = []
  if (campaign.segmentId) {
    const seg = await db
      .select()
      .from(schema.segments)
      .where(
        and(
          eq(schema.segments.id, campaign.segmentId),
          tenantFilter(schema.segments.tenantId, tenantId),
        ),
      )
      .limit(1)
    rules = (seg[0]?.rules as any[]) ?? []
  }
  return resolveSegmentAudience(tenantId, rules)
}

async function sendOneCampaign(campaignId: number): Promise<void> {
  const campaignRows = await db
    .select()
    .from(schema.campaigns)
    .where(eq(schema.campaigns.id, campaignId))
    .limit(1)
  const campaign = campaignRows[0]
  if (!campaign) return

  const recipients = await db
    .select({
      id: schema.campaignMessages.id,
      email: schema.contacts.email,
      name: schema.contacts.name,
      token: schema.campaignMessages.token,
    })
    .from(schema.campaignMessages)
    .innerJoin(schema.contacts, eq(schema.campaignMessages.contactId, schema.contacts.id))
    .where(
      and(
        eq(schema.campaignMessages.campaignId, campaignId),
        eq(schema.campaignMessages.status, "pending"),
      ),
    )

  for (const r of recipients) {
    const unsubscribeUrl = `${APP_URL}/unsubscribe/${r.token}`
    const html = injectTracking(campaign.htmlBody || "", r.token as string)
    const text = (campaign.textBody || "") + `\n\nUnsubscribe: ${unsubscribeUrl}`
    const raw = buildMimeMessage({
      from: campaign.fromAddress || "",
      to: [r.email],
      replyTo: campaign.replyTo || undefined,
      subject: campaign.subject || "",
      text,
      html,
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    })
    try {
      const messageId = await sendRawEmail({
        from: campaign.fromAddress || "",
        to: [r.email],
        replyTo: campaign.replyTo || undefined,
        raw,
      })
      await db
        .update(schema.campaignMessages)
        .set({ sent: true, status: "sent", sesMessageId: messageId, sentAt: new Date() })
        .where(eq(schema.campaignMessages.id, r.id))
    } catch (e: any) {
      await db
        .update(schema.campaignMessages)
        .set({ status: "failed", error: String(e?.message || e).slice(0, 500) })
        .where(eq(schema.campaignMessages.id, r.id))
    }
    await new Promise((res) => setTimeout(res, 50))
  }

  await db
    .update(schema.campaigns)
    .set({ status: "sent", sentAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.campaigns.id, campaignId))
}

campaigns.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const rows = await db
    .select()
    .from(schema.campaigns)
    .where(tenantFilter(schema.campaigns.tenantId, tenantId))
    .orderBy(desc(schema.campaigns.createdAt))
  return c.json({ campaigns: rows })
})

campaigns.post("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const body = await c.req.json()
  if (!body?.name?.trim()) return c.json({ error: "name is required" }, 400)
  const rows = await db
    .insert(schema.campaigns)
    .values({
      tenantId: tenantId as number,
      name: String(body.name).trim(),
      subject: body.subject || null,
      preheader: body.preheader || null,
      fromAddress: body.fromAddress || null,
      replyTo: body.replyTo || null,
      htmlBody: body.htmlBody || null,
      textBody: body.textBody || null,
      segmentId: body.segmentId ? Number(body.segmentId) : null,
      status: "draft",
    })
    .returning()
  return c.json({ campaign: rows[0] }, 201)
})

campaigns.get("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const campaign = await ownedCampaign(id, userId, tenantId)
  if (!campaign) return c.json({ error: "Campaign not found" }, 404)
  const recipients = await db
    .select()
    .from(schema.campaignMessages)
    .where(eq(schema.campaignMessages.campaignId, id))
  const counts = recipients.reduce(
    (acc, r) => {
      acc.total++
      if (r.status === "sent") acc.sent++
      if (r.status === "failed") acc.failed++
      if (r.openedAt) acc.opened++
      if (r.clickedAt) acc.clicked++
      if (r.bouncedAt) acc.bounced++
      if (r.complainedAt) acc.complained++
      if (r.unsubscribedAt) acc.unsubscribed++
      if (r.status === "pending") acc.pending++
      return acc
    },
    {
      total: 0,
      pending: 0,
      sent: 0,
      failed: 0,
      opened: 0,
      clicked: 0,
      bounced: 0,
      complained: 0,
      unsubscribed: 0,
    },
  )
  return c.json({ campaign, counts, recipients })
})

campaigns.patch("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const campaign = await ownedCampaign(id, userId, tenantId)
  if (!campaign) return c.json({ error: "Campaign not found" }, 404)
  if (campaign.status === "sending" || campaign.status === "sent") {
    return c.json({ error: "Campaign cannot be edited after sending" }, 400)
  }
  const body = await c.req.json()
  const updates: Record<string, any> = { updatedAt: new Date() }
  if (typeof body?.name === "string" && body.name.trim()) updates.name = body.name.trim()
  if (typeof body?.subject === "string") updates.subject = body.subject
  if (typeof body?.preheader === "string") updates.preheader = body.preheader
  if (typeof body?.fromAddress === "string") updates.fromAddress = body.fromAddress
  if (typeof body?.replyTo === "string") updates.replyTo = body.replyTo
  if (typeof body?.htmlBody === "string") updates.htmlBody = body.htmlBody
  if (typeof body?.textBody === "string") updates.textBody = body.textBody
  if (body?.segmentId !== undefined)
    updates.segmentId = body.segmentId ? Number(body.segmentId) : null
  if (body?.scheduledAt !== undefined)
    updates.scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null
  await db.update(schema.campaigns).set(updates).where(eq(schema.campaigns.id, id))
  const rows = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, id)).limit(1)
  return c.json({ campaign: rows[0] })
})

campaigns.delete("/:id", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const campaign = await ownedCampaign(id, userId, tenantId)
  if (!campaign) return c.json({ error: "Campaign not found" }, 404)
  await db.delete(schema.campaignMessages).where(eq(schema.campaignMessages.campaignId, id))
  await db.delete(schema.campaigns).where(eq(schema.campaigns.id, id))
  return c.json({ success: true })
})

campaigns.post("/:id/preview", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const campaign = await ownedCampaign(id, userId, tenantId)
  if (!campaign) return c.json({ error: "Campaign not found" }, 404)
  const audience = await audienceForCampaign(campaign, tenantId)
  return c.json({ count: audience.length, sample: audience.slice(0, 20) })
})

campaigns.post("/:id/launch", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const campaign = await ownedCampaign(id, userId, tenantId)
  if (!campaign) return c.json({ error: "Campaign not found" }, 404)
  if (!campaign.subject || !campaign.fromAddress || !campaign.htmlBody) {
    return c.json({ error: "subject, fromAddress and htmlBody are required" }, 400)
  }
  if (campaign.status === "sending" || campaign.status === "sent") {
    return c.json({ error: "Campaign already sent or sending" }, 400)
  }
  const audience = await audienceForCampaign(campaign, tenantId)
  if (audience.length === 0) return c.json({ error: "No eligible recipients" }, 400)

  // materialize recipients
  for (const contact of audience) {
    await db
      .insert(schema.campaignMessages)
      .values({
        campaignId: id,
        contactId: contact.id,
        status: "pending",
        token: crypto.randomUUID(),
        tenantId: tenantId as number,
      })
      .onConflictDoNothing()
  }

  await db
    .update(schema.campaigns)
    .set({ status: "sending", updatedAt: new Date() })
    .where(eq(schema.campaigns.id, id))

  const execCtx = (c as any).executionCtx
  if (execCtx && typeof execCtx.waitUntil === "function") {
    execCtx.waitUntil(sendOneCampaign(id))
  } else {
    // fallback: fire and forget
    sendOneCampaign(id).catch((e) => console.error("campaign send failed", e))
  }

  return c.json({ status: "sending", recipientCount: audience.length }, 202)
})

campaigns.post("/:id/test-send", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  const id = parseInt(c.req.param("id"))
  const campaign = await ownedCampaign(id, userId, tenantId)
  if (!campaign) return c.json({ error: "Campaign not found" }, 404)
  const body = await c.req.json()
  const to = String(body?.to || "").trim()
  if (!to || !to.includes("@")) return c.json({ error: "valid to is required" }, 400)
  const html = injectTracking(campaign.htmlBody || "", "test")
  const text = (campaign.textBody || "") + "\n\n(Test send)"
  const raw = buildMimeMessage({
    from: campaign.fromAddress || "",
    to: [to],
    replyTo: campaign.replyTo || undefined,
    subject: `[TEST] ${campaign.subject || ""}`,
    text,
    html,
  })
  try {
    const messageId = await sendRawEmail({
      from: campaign.fromAddress || "",
      to: [to],
      replyTo: campaign.replyTo || undefined,
      raw,
    })
    return c.json({ success: true, messageId })
  } catch (e: any) {
    return c.json({ error: e?.message || "send failed" }, 500)
  }
})

export default campaigns
