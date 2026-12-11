import { useSignal, useComputed } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type Lead } from "../lib/api"
import { Button, Card, EmptyState, INPUT, PageHeader } from "../components/ui"

// Explee's why_hot is the reply plus the quoted thread it answered. Show the
// part the person actually wrote.
function replyOnly(text: string | null): string {
  if (!text) return ""
  return text.split(/\r?\n\r?\nOn .*?wrote:/i)[0].trim() || text.trim()
}

function when(iso: string | null): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function LeadsPage() {
  const search = useSignal("")
  const syncing = useSignal(false)
  const syncNote = useSignal("")
  const syncError = useSignal("")

  const leadsQuery = useQuery<Lead[]>(() => ({
    queryKey: ["leads", search.value],
    staleTime: 0,
    queryFn: () => api.leads(search.value.trim() || undefined),
  }))
  const leads = useComputed(() => leadsQuery.data.value ?? [])
  const loading = useComputed(() => leadsQuery.isLoading.value)

  const runSync = async () => {
    syncing.value = true
    syncNote.value = ""
    syncError.value = ""
    try {
      const result = await api.syncLeads()
      syncNote.value = `${result.added} new, ${result.updated} updated`
      await queryClient.invalidateQueries({ queryKey: ["leads"] })
    } catch (err: any) {
      syncError.value = err.message || "Sync failed"
    } finally {
      syncing.value = false
    }
  }

  return (
    <div class="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Hot Leads"
        meta={`${leads.value.length} hot lead${leads.value.length === 1 ? "" : "s"}`}
      />

      <Card class="mb-6 p-5">
        <div class="flex flex-wrap items-end gap-3">
          <div class="min-w-52 flex-1">
            <input
              type="search"
              placeholder="Search name, company, reason…"
              class={INPUT}
              value={search.value}
              onInput={(e) => (search.value = (e.target as HTMLInputElement).value)}
            />
          </div>
          <Button onClick={runSync} disabled={syncing.value}>
            {syncing.value ? "Syncing…" : "Sync now"}
          </Button>
        </div>
        <p class="mt-2 text-xs text-sg-muted">
          Pulled from Explee every 10 minutes. A lead that replies again is updated in place.
        </p>
        {syncNote.value && <p class="mt-2 text-sm text-green-600">{syncNote.value}</p>}
        {syncError.value && <p class="mt-2 text-sm text-sg-danger">{syncError.value}</p>}
      </Card>

      {loading.value ? (
        <p class="py-8 text-center text-sm text-sg-muted">Loading…</p>
      ) : leads.value.length === 0 ? (
        <EmptyState
          title="No hot leads yet"
          body="When someone replies with real interest in Explee, they appear here."
        />
      ) : (
        <ul class="grid gap-4 md:grid-cols-2">
          {leads.value.map((lead) => {
            const reply = replyOnly(lead.whyHot)
            return (
              <li key={lead.id}>
                <Card class="flex h-full flex-col p-5">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <h3 class="truncate text-base font-semibold text-sg-text">
                        {lead.name || lead.email || "Unknown lead"}
                      </h3>
                      <p class="truncate text-sm text-sg-muted">
                        {[lead.jobTitle, lead.companyName].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </div>
                    {lead.becameHotAt && (
                      <span class="shrink-0 text-xs text-sg-muted">{when(lead.becameHotAt)}</span>
                    )}
                  </div>

                  <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {lead.email && (
                      <a class="text-sg-primary hover:underline" href={`mailto:${lead.email}`}>
                        {lead.email}
                      </a>
                    )}
                    {lead.companyDomain && (
                      <a
                        class="text-sg-muted hover:underline"
                        href={`https://${lead.companyDomain}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {lead.companyDomain}
                      </a>
                    )}
                    {lead.linkedinUrl && (
                      <a
                        class="text-sg-muted hover:underline"
                        href={lead.linkedinUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        LinkedIn
                      </a>
                    )}
                    {lead.phone && <span class="text-sg-muted">{lead.phone}</span>}
                    {lead.country && <span class="text-sg-muted">{lead.country}</span>}
                  </div>

                  {reply && (
                    <blockquote class="mt-4 line-clamp-6 rounded-sg-md border-l-2 border-sg-primary bg-sg-surface-muted px-3 py-2 text-sm text-sg-text">
                      {reply}
                    </blockquote>
                  )}

                  <p class="mt-auto pt-3 text-xs text-sg-muted">
                    Campaign {lead.campaignId ?? "—"}
                  </p>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default LeadsPage
