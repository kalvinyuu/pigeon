// Explee outreach → hot leads. Read-only client for
// GET /public/api/v1/autogtm/hot-leads; the API key never leaves the server.

export const EXPLEE_BASE_URL = "https://api.explee.com"

export interface ExpleeLead {
  erased?: boolean
  person_id: string
  campaign_id: number
  name?: string | null
  email?: string | null
  job_title?: string | null
  company_name?: string | null
  company_domain?: string | null
  linkedin_url?: string | null
  country?: string | null
  phone?: string | null
  why_hot?: string | null
  became_hot_at?: string | null
  replied_at?: string | null
}

interface HotLeadsPage {
  leads: ExpleeLead[]
  total: number
  has_more: boolean
  next_offset: number | null
}

export interface FetchHotLeadsOptions {
  apiKey: string
  projectId: string
  since?: string | null
  baseUrl?: string
  pageSize?: number
  maxPages?: number
}

export async function fetchHotLeads(
  options: FetchHotLeadsOptions,
): Promise<{ leads: ExpleeLead[]; nextSince: string | null; total: number }> {
  const baseUrl = (options.baseUrl ?? EXPLEE_BASE_URL).replace(/\/+$/, "")
  const leads: ExpleeLead[] = []
  const pageSize = options.pageSize ?? 200
  const maxPages = options.maxPages ?? 10
  let offset = 0
  let total = 0
  let newest = 0
  let nextSince: string | null = null

  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({
      project_id: options.projectId,
      source: "agent",
      limit: String(pageSize),
      offset: String(offset),
    })
    if (options.since) params.set("since", options.since)

    const res = await fetch(`${baseUrl}/public/api/v1/autogtm/hot-leads?${params}`, {
      headers: { "x-api-key": options.apiKey, accept: "application/json" },
    })
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300)
      throw new Error(`Explee hot-leads failed (${res.status}): ${body}`)
    }
    const data = (await res.json()) as HotLeadsPage
    total = data.total ?? total
    for (const lead of data.leads ?? []) {
      if (!lead?.person_id) continue
      leads.push(lead)
      if (lead.became_hot_at) {
        const at = new Date(lead.became_hot_at).getTime()
        if (!Number.isNaN(at) && at > newest) {
          newest = at
          nextSince = lead.became_hot_at
        }
      }
    }
    if (!data.has_more || data.next_offset == null) break
    offset = data.next_offset
  }

  return { leads, nextSince, total }
}
