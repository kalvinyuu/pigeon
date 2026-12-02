import { useSignal, useComputed, useSignalEffect } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type Campaign, type Segment } from "../lib/api"
import { accounts } from "../lib/mailbox"
import { Button, Card, Field, INPUT, PageHeader } from "../components/ui"

function CampaignsPage() {
  const selectedId = useSignal<number | null>(null)
  const name = useSignal("")
  const subject = useSignal("")
  const preheader = useSignal("")
  const fromAddress = useSignal("")
  const replyTo = useSignal("")
  const segmentId = useSignal("")
  const htmlBody = useSignal("")
  const textBody = useSignal("")
  const saving = useSignal(false)
  const error = useSignal("")
  const testTo = useSignal("")
  const testResult = useSignal("")
  const previewCount = useSignal<number | null>(null)

  const campaignsQuery = useQuery<Campaign[]>(() => ({
    queryKey: ["campaigns"],
    staleTime: 0,
    queryFn: () => api.campaigns(),
  }))
  const campaigns = useComputed(() => campaignsQuery.data.value ?? [])

  const segmentsQuery = useQuery<Segment[]>(() => ({
    queryKey: ["segments"],
    staleTime: 0,
    queryFn: () => api.segments(),
  }))
  const segments = useComputed(() => segmentsQuery.data.value ?? [])

  const detailQuery = useQuery(() => ({
    queryKey: ["campaign", selectedId.value],
    staleTime: 0,
    enabled: selectedId.value !== null,
    queryFn: () => api.campaign(selectedId.value as number),
  }))

  const detail = useComputed(() => detailQuery.data.value)
  const counts = useComputed(() => detail.value?.counts ?? null)

  useSignalEffect(() => {
    if (accounts.value.length > 0 && !fromAddress.value) {
      fromAddress.value = accounts.value[0].email
    }
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["campaigns"] })
    if (selectedId.value)
      await queryClient.invalidateQueries({ queryKey: ["campaign", selectedId.value] })
  }

  const resetForm = () => {
    name.value = ""
    subject.value = ""
    preheader.value = ""
    fromAddress.value = accounts.value[0]?.email ?? ""
    replyTo.value = ""
    segmentId.value = ""
    htmlBody.value = ""
    textBody.value = ""
    previewCount.value = null
    error.value = ""
  }

  const loadCampaign = (campaign: Campaign) => {
    selectedId.value = campaign.id
    name.value = campaign.name
    subject.value = campaign.subject || ""
    preheader.value = campaign.preheader || ""
    fromAddress.value = campaign.fromAddress || accounts.value[0]?.email || ""
    replyTo.value = campaign.replyTo || ""
    segmentId.value = campaign.segmentId ? String(campaign.segmentId) : ""
    htmlBody.value = campaign.htmlBody || ""
    textBody.value = campaign.textBody || ""
    previewCount.value = null
    error.value = ""
  }

  const saveCampaign = async (e: Event) => {
    e.preventDefault()
    if (!name.value.trim()) return
    saving.value = true
    error.value = ""
    try {
      const payload = {
        name: name.value.trim(),
        subject: subject.value,
        preheader: preheader.value,
        fromAddress: fromAddress.value,
        replyTo: replyTo.value,
        htmlBody: htmlBody.value,
        textBody: textBody.value,
        segmentId: segmentId.value ? Number(segmentId.value) : null,
      }
      if (selectedId.value) {
        await api.updateCampaign(selectedId.value, payload)
      } else {
        const created = await api.createCampaign(payload)
        selectedId.value = created.id
      }
      await refresh()
    } catch (err: any) {
      error.value = err.message || "Could not save campaign"
    } finally {
      saving.value = false
    }
  }

  const runPreview = async () => {
    if (!selectedId.value) return
    try {
      const result = await api.previewCampaign(selectedId.value)
      previewCount.value = result.count
    } catch (err: any) {
      error.value = err.message || "Could not preview audience"
    }
  }

  const launch = async () => {
    if (!selectedId.value) return
    if (!confirm("Launch this campaign?")) return
    try {
      const result = await api.launchCampaign(selectedId.value)
      testResult.value = `Launched to ${result.recipientCount} recipients`
      await refresh()
    } catch (err: any) {
      error.value = err.message || "Could not launch campaign"
    }
  }

  const resume = async () => {
    if (!selectedId.value) return
    try {
      await api.resumeCampaign(selectedId.value)
      testResult.value = "Resumed - sending the pending recipients"
      await refresh()
    } catch (err: any) {
      error.value = err.message || "Could not resume campaign"
    }
  }

  const sendTest = async () => {
    if (!selectedId.value || !testTo.value.trim()) return
    try {
      const result = await api.testSendCampaign(selectedId.value, testTo.value.trim())
      testResult.value = `Test sent (${result.messageId})`
    } catch (err: any) {
      testResult.value = err.message || "Test send failed"
    }
  }

  const deleteCampaign = async (id: number) => {
    await api.deleteCampaign(id).catch(() => {})
    if (selectedId.value === id) {
      selectedId.value = null
      resetForm()
    }
    await refresh()
  }

  return (
    <div class="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Campaigns"
        meta="Build a segment, preview the audience, then launch"
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              selectedId.value = null
              resetForm()
            }}
          >
            New campaign
          </Button>
        }
      />

      <div class="grid gap-6 lg:grid-cols-[260px_1fr]">
        <Card class="p-3">
          {campaigns.value.length === 0 ? (
            <p class="px-2 py-6 text-sm text-sg-muted">No campaigns yet.</p>
          ) : (
            <ul class="space-y-1">
              {campaigns.value.map((campaign) => (
                <li key={campaign.id}>
                  <button
                    type="button"
                    onClick={() => loadCampaign(campaign)}
                    class={`w-full rounded-sg-md px-3 py-2 text-left text-sm transition-colors ${
                      selectedId.value === campaign.id
                        ? "bg-sg-surface-muted font-medium text-sg-text"
                        : "text-sg-muted hover:bg-sg-surface-muted hover:text-sg-text"
                    }`}
                  >
                    <span class="block truncate font-medium text-sg-text">{campaign.name}</span>
                    <span class="block text-xs text-sg-muted">{campaign.status}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card class="p-5">
          <form onSubmit={saveCampaign} class="space-y-4">
            <Field label="Campaign name" htmlFor="campaign-name">
              <input
                id="campaign-name"
                class={INPUT}
                required
                value={name.value}
                onInput={(e) => (name.value = (e.target as HTMLInputElement).value)}
              />
            </Field>
            <div class="grid gap-3 sm:grid-cols-2">
              <Field label="Subject" htmlFor="campaign-subject">
                <input
                  id="campaign-subject"
                  class={INPUT}
                  value={subject.value}
                  onInput={(e) => (subject.value = (e.target as HTMLInputElement).value)}
                />
              </Field>
              <Field label="Preheader" htmlFor="campaign-preheader">
                <input
                  id="campaign-preheader"
                  class={INPUT}
                  value={preheader.value}
                  onInput={(e) => (preheader.value = (e.target as HTMLInputElement).value)}
                />
              </Field>
            </div>
            <div class="grid gap-3 sm:grid-cols-2">
              <Field label="From" htmlFor="campaign-from">
                <input
                  id="campaign-from"
                  class={INPUT}
                  value={fromAddress.value}
                  onInput={(e) => (fromAddress.value = (e.target as HTMLInputElement).value)}
                />
              </Field>
              <Field label="Reply to" htmlFor="campaign-reply">
                <input
                  id="campaign-reply"
                  class={INPUT}
                  value={replyTo.value}
                  onInput={(e) => (replyTo.value = (e.target as HTMLInputElement).value)}
                />
              </Field>
            </div>
            <Field label="Segment" htmlFor="campaign-segment">
              <select
                id="campaign-segment"
                class={INPUT}
                value={segmentId.value}
                onChange={(e) => (segmentId.value = (e.target as HTMLSelectElement).value)}
              >
                <option value="">All subscribed contacts</option>
                {segments.value.map((segment) => (
                  <option key={segment.id} value={segment.id}>
                    {segment.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="HTML body" htmlFor="campaign-html">
              <textarea
                id="campaign-html"
                class={INPUT}
                rows={8}
                value={htmlBody.value}
                onInput={(e) => (htmlBody.value = (e.target as HTMLTextAreaElement).value)}
                placeholder="<p>Hello {{name}}</p>"
              />
            </Field>
            <Field label="Text body" htmlFor="campaign-text">
              <textarea
                id="campaign-text"
                class={INPUT}
                rows={4}
                value={textBody.value}
                onInput={(e) => (textBody.value = (e.target as HTMLTextAreaElement).value)}
              />
            </Field>

            {error.value && <p class="text-sm text-sg-danger">{error.value}</p>}

            <div class="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving.value || !name.value.trim()}>
                {saving.value ? "Saving…" : selectedId.value ? "Save changes" : "Create campaign"}
              </Button>
              {selectedId.value && (
                <>
                  <Button variant="secondary" onClick={runPreview}>
                    Preview audience
                  </Button>
                  {previewCount.value !== null && (
                    <span class="text-sm text-sg-muted">
                      {previewCount.value} eligible recipients
                    </span>
                  )}
                </>
              )}
            </div>
          </form>

          {selectedId.value && (
            <div class="mt-6 border-t border-sg-border pt-6">
              {counts.value && (
                <div class="mb-4 grid grid-cols-3 gap-3 text-center text-sm sm:grid-cols-5">
                  <div>
                    <p class="text-lg font-semibold text-sg-text">{counts.value.total}</p>
                    <p class="text-xs text-sg-muted">Recipients</p>
                  </div>
                  <div>
                    <p class="text-lg font-semibold text-sg-text">{counts.value.sent}</p>
                    <p class="text-xs text-sg-muted">Sent</p>
                  </div>
                  <div>
                    <p class="text-lg font-semibold text-sg-text">{counts.value.opened}</p>
                    <p class="text-xs text-sg-muted">Opened</p>
                  </div>
                  <div>
                    <p class="text-lg font-semibold text-sg-text">{counts.value.clicked}</p>
                    <p class="text-xs text-sg-muted">Clicked</p>
                  </div>
                  <div>
                    <p class="text-lg font-semibold text-sg-text">{counts.value.unsubscribed}</p>
                    <p class="text-xs text-sg-muted">Unsubscribed</p>
                  </div>
                </div>
              )}
              <div class="flex flex-wrap items-center gap-3">
                <input
                  type="email"
                  placeholder="test@example.com"
                  class={INPUT}
                  value={testTo.value}
                  onInput={(e) => (testTo.value = (e.target as HTMLInputElement).value)}
                />
                <Button variant="secondary" onClick={sendTest}>
                  Send test
                </Button>
                <Button
                  onClick={launch}
                  disabled={
                    detail.value?.campaign.status === "sending" ||
                    detail.value?.campaign.status === "sent"
                  }
                >
                  {detail.value?.campaign.status === "sending"
                    ? "Sending…"
                    : detail.value?.campaign.status === "sent"
                      ? "Sent"
                      : "Launch"}
                </Button>
                {(detail.value?.campaign.status === "sending" ||
                  detail.value?.campaign.status === "paused") && (
                  <Button variant="secondary" onClick={resume}>
                    Resume
                  </Button>
                )}
                <Button variant="danger" onClick={() => deleteCampaign(selectedId.value as number)}>
                  Delete
                </Button>
              </div>
              {testResult.value && <p class="mt-2 text-sm text-sg-muted">{testResult.value}</p>}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

export default CampaignsPage
