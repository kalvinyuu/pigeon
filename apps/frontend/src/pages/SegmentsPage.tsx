import { useSignal, useComputed } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type Segment, type SegmentRule } from "../lib/api"
import { Button, Card, EmptyState, Field, INPUT, PageHeader } from "../components/ui"

const FIELDS = [
  { value: "consentStatus", label: "Consent status" },
  { value: "source", label: "Source" },
  { value: "tag", label: "Tag" },
  { value: "lastActivity", label: "Last activity (days)" },
  { value: "email", label: "Email" },
  { value: "name", label: "Name" },
]

const OPS = [
  { value: "eq", label: "is" },
  { value: "ne", label: "is not" },
  { value: "contains", label: "contains" },
  { value: "within_days", label: "within days" },
  { value: "not_within_days", label: "not within days" },
]

function SegmentsPage() {
  const name = useSignal("")
  const field = useSignal("consentStatus")
  const op = useSignal("eq")
  const value = useSignal("subscribed")
  const rules = useSignal<SegmentRule[]>([])
  const saving = useSignal(false)
  const error = useSignal("")
  const preview = useSignal<{ id: number; count: number; sample: any[] } | null>(null)

  const segmentsQuery = useQuery<Segment[]>(() => ({
    queryKey: ["segments"],
    staleTime: 0,
    queryFn: () => api.segments(),
  }))
  const segments = useComputed(() => segmentsQuery.data.value ?? [])

  const refresh = async () => queryClient.invalidateQueries({ queryKey: ["segments"] })

  const addRule = () => {
    if (!value.value.trim()) return
    rules.value = [...rules.value, { field: field.value, op: op.value, value: value.value.trim() }]
    value.value = ""
  }

  const removeRule = (index: number) => {
    rules.value = rules.value.filter((_, i) => i !== index)
  }

  const createSegment = async (e: Event) => {
    e.preventDefault()
    if (!name.value.trim()) return
    saving.value = true
    error.value = ""
    try {
      await api.createSegment({ name: name.value.trim(), rules: rules.value })
      name.value = ""
      rules.value = []
      await refresh()
    } catch (err: any) {
      error.value = err.message || "Could not create segment"
    } finally {
      saving.value = false
    }
  }

  const runPreview = async (segment: Segment) => {
    try {
      const result = await api.previewSegment(segment.id)
      preview.value = { id: segment.id, count: result.count, sample: result.sample }
    } catch (err: any) {
      error.value = err.message || "Could not preview segment"
    }
  }

  const deleteSegment = async (id: number) => {
    await api.deleteSegment(id).catch(() => {})
    if (preview.value?.id === id) preview.value = null
    await refresh()
  }

  return (
    <div class="mx-auto max-w-4xl px-6 py-8">
      <PageHeader title="Segments" meta="Rules decide who is eligible for a campaign" />

      <Card class="mb-6 p-5">
        <form onSubmit={createSegment} class="space-y-4">
          <Field label="Segment name" htmlFor="segment-name">
            <input
              id="segment-name"
              class={INPUT}
              value={name.value}
              onInput={(e) => (name.value = (e.target as HTMLInputElement).value)}
              placeholder="Active customers"
              required
            />
          </Field>
          <div class="grid gap-2 sm:grid-cols-4">
            <select
              class={INPUT}
              value={field.value}
              onChange={(e) => (field.value = (e.target as HTMLSelectElement).value)}
            >
              {FIELDS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              class={INPUT}
              value={op.value}
              onChange={(e) => (op.value = (e.target as HTMLSelectElement).value)}
            >
              {OPS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <input
              class={INPUT}
              value={value.value}
              onInput={(e) => (value.value = (e.target as HTMLInputElement).value)}
              placeholder="value"
            />
            <Button variant="secondary" onClick={addRule}>
              Add rule
            </Button>
          </div>
          {rules.value.length > 0 && (
            <ul class="flex flex-wrap gap-2">
              {rules.value.map((rule, index) => (
                <li
                  key={index}
                  class="inline-flex items-center gap-2 rounded-full border border-sg-border bg-sg-surface-muted px-3 py-1 text-xs"
                >
                  {rule.field} {rule.op} {String(rule.value)}
                  <button
                    type="button"
                    class="text-sg-muted hover:text-sg-danger"
                    onClick={() => removeRule(index)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error.value && <p class="text-sm text-sg-danger">{error.value}</p>}
          <Button type="submit" disabled={saving.value || !name.value.trim()}>
            {saving.value ? "Saving…" : "Create segment"}
          </Button>
        </form>
      </Card>

      {segments.value.length === 0 ? (
        <EmptyState
          title="No segments yet"
          body="Create a rule-based segment, then preview exactly who matches."
        />
      ) : (
        <ul class="space-y-3">
          {segments.value.map((segment) => (
            <li key={segment.id} class="rounded-sg-lg border border-sg-border bg-sg-surface p-4">
              <div class="flex flex-wrap items-center gap-3">
                <span class="font-medium text-sg-text">{segment.name}</span>
                <span class="text-xs text-sg-muted">
                  {segment.rules.length} rule{segment.rules.length === 1 ? "" : "s"}
                </span>
                <div class="ml-auto flex gap-2">
                  <Button variant="secondary" onClick={() => runPreview(segment)}>
                    Preview
                  </Button>
                  <Button variant="ghost" onClick={() => deleteSegment(segment.id)}>
                    Delete
                  </Button>
                </div>
              </div>
              {preview.value?.id === segment.id && (
                <div class="mt-3 border-t border-sg-border pt-3 text-sm">
                  <p class="text-sg-text">
                    <strong>{preview.value.count}</strong> eligible recipients
                  </p>
                  <p class="mt-1 text-xs text-sg-muted">
                    {preview.value.sample.map((c) => c.email).join(", ")}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default SegmentsPage
