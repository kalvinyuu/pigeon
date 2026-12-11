// Pulls new hot leads from Explee into pigeon's personal CRM table. Runs on its
// own 10-minute cron; the `since` cursor lives in KV so an idle run never has to
// touch Postgres.

import { and, asc, eq, inArray } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { fetchHotLeads, type ExpleeLead } from "./explee.js"
import { syncStore } from "./sync-store.js"

const SINCE_KEY = "explee:since"
const LAST_RUN_KEY = "explee:lastRun"

export interface LeadsSyncResult {
  total: number
  added: number
  updated: number
  skipped: number
  nextSince: string | null
  error?: string
}

async function defaultUserId(): Promise<string | null> {
  const rows = await db
    .select({ userId: schema.emailAccounts.userId })
    .from(schema.emailAccounts)
    .orderBy(asc(schema.emailAccounts.createdAt))
    .limit(1)
  return rows[0]?.userId ?? null
}

function toValues(userId: string, lead: ExpleeLead) {
  return {
    userId,
    personId: lead.person_id,
    email: lead.email ?? null,
    name: lead.name ?? null,
    jobTitle: lead.job_title ?? null,
    companyName: lead.company_name ?? null,
    companyDomain: lead.company_domain ?? null,
    linkedinUrl: lead.linkedin_url ?? null,
    country: lead.country ?? null,
    phone: lead.phone ?? null,
    whyHot: lead.why_hot ?? null,
    campaignId: lead.campaign_id ?? null,
    source: "explee",
    becameHotAt: lead.became_hot_at ? new Date(lead.became_hot_at) : null,
    repliedAt: lead.replied_at ? new Date(lead.replied_at) : null,
  }
}

export async function syncHotLeads(targetUserId?: string | null): Promise<LeadsSyncResult> {
  const empty: LeadsSyncResult = {
    total: 0,
    added: 0,
    updated: 0,
    skipped: 0,
    nextSince: null,
  }
  const apiKey = process.env.EXPLEE_API_KEY
  if (!apiKey) return { ...empty, error: "EXPLEE_API_KEY is not set" }

  const store = syncStore()
  const since = await store.get(SINCE_KEY)
  const projectId = process.env.EXPLEE_PROJECT_ID || "79137"

  try {
    const { leads, nextSince, total } = await fetchHotLeads({ apiKey, projectId, since })
    const userId = targetUserId ?? (await defaultUserId())
    if (!userId) return { ...empty, total, error: "no pigeon user to own the leads" }

    // Erased contacts are PII-free skeletons; there is nothing useful to store.
    const usable = leads.filter((lead) => !lead.erased)
    const skipped = leads.length - usable.length

    const personIds = [...new Set(usable.map((lead) => lead.person_id))]
    const existingRows = personIds.length
      ? await db
          .select({ personId: schema.leads.personId })
          .from(schema.leads)
          .where(and(eq(schema.leads.userId, userId), inArray(schema.leads.personId, personIds)))
      : []
    const existing = new Set(existingRows.map((row) => row.personId))

    let added = 0
    let updated = 0
    for (const lead of usable) {
      const values = toValues(userId, lead)
      await db
        .insert(schema.leads)
        .values({ id: crypto.randomUUID(), ...values })
        .onConflictDoUpdate({
          target: [schema.leads.userId, schema.leads.personId],
          set: {
            email: values.email,
            name: values.name,
            jobTitle: values.jobTitle,
            companyName: values.companyName,
            companyDomain: values.companyDomain,
            linkedinUrl: values.linkedinUrl,
            country: values.country,
            phone: values.phone,
            whyHot: values.whyHot,
            campaignId: values.campaignId,
            becameHotAt: values.becameHotAt,
            repliedAt: values.repliedAt,
            updatedAt: new Date(),
          },
        })
      if (existing.has(lead.person_id)) updated++
      else added++
    }

    if (nextSince) await store.put(SINCE_KEY, nextSince)
    await store.put(LAST_RUN_KEY, new Date().toISOString())
    return { total, added, updated, skipped, nextSince }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error("[explee] hot-lead sync failed:", message)
    return { ...empty, error: message }
  }
}
