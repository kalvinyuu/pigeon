import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { tenantFilter } from "./auth.js"
import type { SegmentRule } from "@shopg41/db"

export interface ResolvedContact {
  id: number
  email: string
  name: string | null
  source: string
  tags: string[]
  consentStatus: string
  lastActivity: Date | null
  unsubscribedAt: Date | null
  bouncedAt: Date | null
  complainedAt: Date | null
}

export async function loadTenantContacts(tenantId: number | null): Promise<ResolvedContact[]> {
  const rows = await db
    .select()
    .from(schema.contacts)
    .where(tenantFilter(schema.contacts.tenantId, tenantId))
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    source: r.source,
    tags: (r.tags as string[] | null) ?? [],
    consentStatus: r.consentStatus,
    lastActivity: r.lastActivity,
    unsubscribedAt: r.unsubscribedAt,
    bouncedAt: r.bouncedAt,
    complainedAt: r.complainedAt,
  }))
}

export async function loadSuppressedEmails(tenantId: number | null): Promise<Set<string>> {
  const rows = await db
    .select({ email: schema.suppressions.email })
    .from(schema.suppressions)
    .where(tenantFilter(schema.suppressions.tenantId, tenantId))
  return new Set(rows.map((r) => (r.email || "").toLowerCase()))
}

function daysAgo(date: Date | null): number | null {
  if (!date) return null
  return (Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24)
}

export function applyRules(rules: SegmentRule[], contacts: ResolvedContact[]): ResolvedContact[] {
  return contacts.filter((c) => {
    return (rules ?? []).every((rule) => {
      const field = rule.field
      const op = rule.op
      const value = rule.value
      let actual: any
      if (field === "tag") actual = c.tags
      else if (field === "lastActivity") actual = c.lastActivity
      else if (field === "consentStatus") actual = c.consentStatus
      else if (field === "source") actual = c.source
      else if (field === "email") actual = c.email
      else if (field === "name") actual = c.name ?? ""
      else actual = (c as any)[field]

      switch (op) {
        case "eq":
          return actual === value
        case "ne":
          return actual !== value
        case "contains":
          if (Array.isArray(actual)) return actual.includes(String(value))
          return String(actual ?? "")
            .toLowerCase()
            .includes(String(value).toLowerCase())
        case "gt":
          return Number(actual) > Number(value)
        case "lt":
          return Number(actual) < Number(value)
        case "in":
          return Array.isArray(value) && value.map(String).includes(String(actual))
        case "within_days": {
          const d = daysAgo(c.lastActivity)
          return d !== null && d <= Number(value)
        }
        case "not_within_days": {
          const d = daysAgo(c.lastActivity)
          return d === null || d > Number(value)
        }
        default:
          return true
      }
    })
  })
}

export function filterEligible(
  contacts: ResolvedContact[],
  suppressed: Set<string>,
  ownEmails: Set<string>,
): ResolvedContact[] {
  const seen = new Set<string>()
  const out: ResolvedContact[] = []
  for (const c of contacts) {
    const email = c.email.toLowerCase()
    if (seen.has(email)) continue
    if (suppressed.has(email)) continue
    if (ownEmails.has(email)) continue
    if (c.consentStatus !== "subscribed") continue
    if (c.unsubscribedAt || c.bouncedAt || c.complainedAt) continue
    if (isRoleAddress(email)) continue
    seen.add(email)
    out.push(c)
  }
  return out
}

function isRoleAddress(email: string): boolean {
  const local = email.split("@")[0] || ""
  return ["info", "sales", "support", "admin", "contact", "hello", "noreply", "no-reply"].includes(
    local,
  )
}

export async function resolveSegmentAudience(
  tenantId: number | null,
  rules: SegmentRule[],
): Promise<ResolvedContact[]> {
  const contacts = await loadTenantContacts(tenantId)
  const matched = applyRules(rules, contacts)
  const suppressed = await loadSuppressedEmails(tenantId)
  const ownRows = await db
    .select({ email: schema.emailAccounts.email })
    .from(schema.emailAccounts)
    .where(tenantFilter(schema.emailAccounts.tenantId, tenantId))
  const ownEmails = new Set(ownRows.map((r) => (r.email || "").toLowerCase()))
  return filterEligible(matched, suppressed, ownEmails)
}
