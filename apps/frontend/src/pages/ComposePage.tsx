import { useSignal, useSignalEffect } from "@preact/signals"
import { route } from "preact-router"
import { queryClient } from "@shopg41/ui"
import { api, type Attachment } from "../lib/api"
import { accounts, activeAccount, loadMailbox } from "../lib/mailbox"
import { AirmailStripe, Button, Card, Field, INPUT, PageHeader } from "../components/ui"

function getQuery() {
  return new URLSearchParams(window.location.search)
}

const quoteText = (text: string) =>
  (text || "")
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")

function ComposePage({ replyTo }: { replyTo?: string; [key: string]: any }) {
  const from = useSignal("")
  const to = useSignal("")
  const cc = useSignal("")
  const bcc = useSignal("")
  const subject = useSignal("")
  const body = useSignal("")
  const sending = useSignal(false)
  const saving = useSignal(false)
  const draftId = useSignal("")
  const savedFlash = useSignal("")
  const composeError = useSignal("")
  const showCcBcc = useSignal(false)
  const attachments = useSignal<Attachment[]>([])
  const uploading = useSignal(false)
  const attachmentError = useSignal("")

  const mode = getQuery().get("mode")
  const draftParam = getQuery().get("draft")

  const replyToSignal = useSignal(replyTo)
  const modeSignal = useSignal(mode)
  const draftParamSignal = useSignal(draftParam)
  if (replyToSignal.value !== replyTo) replyToSignal.value = replyTo
  if (modeSignal.value !== mode) modeSignal.value = mode
  if (draftParamSignal.value !== draftParam) draftParamSignal.value = draftParam

  useSignalEffect(() => {
    const draftParam = draftParamSignal.value
    const replyTo = replyToSignal.value
    const mode = modeSignal.value

    draftId.value = ""
    savedFlash.value = ""
    composeError.value = ""
    to.value = ""
    cc.value = ""
    bcc.value = ""
    subject.value = ""
    body.value = ""
    attachments.value = []
    attachmentError.value = ""

    loadMailbox().then(async () => {
      if (!from.value) {
        from.value = activeAccount.value?.email ?? accounts.value[0]?.email ?? ""
      }

      if (draftParam) {
        try {
          const d = await queryClient.fetchQuery({
            queryKey: ["email", draftParam],
            queryFn: () => api.email(draftParam),
          })
          draftId.value = draftParam
          from.value = d.email.fromAddress || from.value
          to.value = d.email.toAddress || ""
          cc.value = d.email.cc || ""
          bcc.value = d.email.bcc || ""
          subject.value = d.email.subject || ""
          body.value = d.text
          attachments.value = d.attachments ?? []
          showCcBcc.value = !!(d.email.cc || d.email.bcc)
        } catch {}
        return
      }

      if (replyTo && mode) {
        try {
          const d = await queryClient.fetchQuery({
            queryKey: ["email", replyTo],
            queryFn: () => api.email(replyTo),
          })
          const e = d.email
          const date = e.receivedAt ? new Date(e.receivedAt).toLocaleString() : ""
          const sender = e.fromName ? `${e.fromName} <${e.fromAddress}>` : e.fromAddress

          if (mode === "reply") {
            to.value = e.fromAddress
            subject.value = /^re:/i.test(e.subject || "")
              ? e.subject || ""
              : `Re: ${e.subject || ""}`
            body.value = `\n\nOn ${date}, ${sender} wrote:\n\n${quoteText(d.text)}`
          } else if (mode === "forward") {
            subject.value = /^fwd:/i.test(e.subject || "")
              ? e.subject || ""
              : `Fwd: ${e.subject || ""}`
            body.value =
              `\n\n---------- Forwarded message ----------\n` +
              `From: ${sender}\nDate: ${date}\nSubject: ${e.subject || ""}\nTo: ${e.toAddress || ""}\n\n${d.text}`
          }
        } catch {}
      }
    })
  })

  // Warn on tab close / reload with an unsent message on screen.
  useSignalEffect(() => {
    const dirty = !!(
      to.value.trim() ||
      cc.value.trim() ||
      bcc.value.trim() ||
      subject.value.trim() ||
      body.value.trim()
    )
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  })

  const handleSend = async () => {
    if (!to.value.trim() || !subject.value.trim() || !from.value) return
    sending.value = true
    composeError.value = ""
    try {
      const res = await api.send({
        from: from.value,
        to: to.value
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean),
        cc: cc.value
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean),
        bcc: bcc.value
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean),
        subject: subject.value.trim(),
        text: body.value,
        attachments: attachments.value.map((attachment) => attachment.id),
        draftId: draftId.value || undefined,
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Failed to send")
      }
      if (draftId.value) {
        await api.deleteEmail(draftId.value).catch(() => {})
      }
      subject.value = ""
      body.value = ""
      attachments.value = []
      route("/sent")
    } catch (err: any) {
      composeError.value = err.message || "Failed to send. Try again."
      sending.value = false
    }
  }

  const handleSaveDraft = async () => {
    if (!from.value) return
    saving.value = true
    composeError.value = ""
    const payload = {
      from: from.value,
      to: to.value,
      cc: cc.value,
      bcc: bcc.value,
      subject: subject.value,
      text: body.value,
      attachments: attachments.value.map((attachment) => attachment.id),
    }
    try {
      if (draftId.value) {
        await api.updateDraft(draftId.value, payload)
      } else {
        const res = await api.createDraft(payload)
        draftId.value = res.id
      }
      savedFlash.value = "Draft saved"
      setTimeout(() => (savedFlash.value = ""), 2000)
    } catch (err: any) {
      composeError.value = err.message || "Failed to save draft."
    } finally {
      saving.value = false
    }
  }

  const handleFiles = async (event: Event) => {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    if (files.length === 0) return
    attachmentError.value = ""
    uploading.value = true
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB`)
        const attachment = await api.uploadAttachment(file)
        attachments.value = [...attachments.value, attachment]
      }
    } catch (err: any) {
      attachmentError.value = err.message || "Could not attach that file."
    } finally {
      uploading.value = false
      input.value = ""
    }
  }

  const removeAttachment = async (id: string) => {
    attachments.value = attachments.value.filter((attachment) => attachment.id !== id)
    await api.deleteAttachment(id).catch(() => {})
  }

  const fromField =
    accounts.value.length > 1 ? (
      <select
        id="compose-from"
        name="from"
        value={from}
        onInput={(e) => (from.value = (e.target as HTMLSelectElement).value)}
        class={INPUT}
      >
        {accounts.value.map((a) => (
          <option value={a.email} key={a.id}>
            {a.email}
          </option>
        ))}
      </select>
    ) : (
      <input
        id="compose-from"
        name="from"
        type="email"
        autoComplete="off"
        spellcheck={false}
        value={from}
        onInput={(e) => (from.value = (e.target as HTMLInputElement).value)}
        placeholder="you@yourdomain.com"
        class={INPUT}
      />
    )

  const sendDisabled = sending.value || !to.value.trim() || !subject.value.trim() || !from.value

  return (
    <div class="mx-auto max-w-2xl px-6 py-8">
      <PageHeader title="New message" />
      <AirmailStripe class="mb-5 rounded-full" />
      <Card class="p-5">
        <div class="space-y-3">
          <Field label="From" htmlFor="compose-from">
            {fromField}
          </Field>
          <Field label="To" htmlFor="compose-to">
            <input
              id="compose-to"
              name="to"
              type="text"
              inputMode="email"
              autoComplete="off"
              spellcheck={false}
              value={to}
              onInput={(e) => (to.value = (e.target as HTMLInputElement).value)}
              placeholder="name@example.com"
              class={INPUT}
            />
          </Field>
          {showCcBcc.value ? (
            <>
              <Field label="Cc" htmlFor="compose-cc">
                <input
                  id="compose-cc"
                  name="cc"
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  spellcheck={false}
                  value={cc}
                  onInput={(e) => (cc.value = (e.target as HTMLInputElement).value)}
                  class={INPUT}
                />
              </Field>
              <Field label="Bcc" htmlFor="compose-bcc">
                <input
                  id="compose-bcc"
                  name="bcc"
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  spellcheck={false}
                  value={bcc}
                  onInput={(e) => (bcc.value = (e.target as HTMLInputElement).value)}
                  class={INPUT}
                />
              </Field>
            </>
          ) : (
            <button
              type="button"
              class="text-xs text-sg-muted transition-colors hover:text-sg-text"
              onClick={() => (showCcBcc.value = true)}
            >
              Add Cc/Bcc
            </button>
          )}
          <Field label="Subject" htmlFor="compose-subject">
            <input
              id="compose-subject"
              name="subject"
              type="text"
              autoComplete="off"
              spellcheck={false}
              value={subject}
              onInput={(e) => (subject.value = (e.target as HTMLInputElement).value)}
              placeholder="Subject"
              class={INPUT}
            />
          </Field>
        </div>

        <textarea
          aria-label="Message"
          name="body"
          value={body}
          onInput={(e) => (body.value = (e.target as HTMLTextAreaElement).value)}
          placeholder="Write your message…"
          class="mt-3 min-h-64 w-full resize-y rounded-sg-md border border-sg-border bg-sg-surface px-3 py-2 text-sm leading-relaxed text-sg-text placeholder:text-sg-muted focus:border-sg-primary"
        />

        <div class="mt-3 flex flex-wrap items-center gap-2">
          <label
            class={`inline-flex cursor-pointer items-center gap-1.5 rounded-sg-md border border-sg-border bg-sg-surface px-3 py-1.5 text-sm text-sg-text transition-colors hover:bg-sg-surface-muted ${
              uploading.value ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <input
              type="file"
              multiple
              class="sr-only"
              disabled={uploading.value}
              onChange={handleFiles}
            />
            {uploading.value ? "Uploading…" : "Attach files"}
          </label>
          {attachments.value.map((attachment) => (
            <span
              key={attachment.id}
              class="inline-flex items-center gap-1.5 rounded-full border border-sg-border bg-sg-surface-muted px-2.5 py-1 text-xs text-sg-text"
            >
              <span class="max-w-40 truncate">{attachment.filename}</span>
              <button
                type="button"
                aria-label={`Remove ${attachment.filename}`}
                onClick={() => removeAttachment(attachment.id)}
                class="text-sg-muted hover:text-sg-danger"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
        {attachmentError.value && (
          <p role="alert" class="mt-2 text-sm text-sg-danger">
            {attachmentError.value}
          </p>
        )}

        {composeError.value && (
          <p role="alert" class="mt-2 text-sm text-sg-danger">
            {composeError.value}
          </p>
        )}

        <div class="mt-4 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <Button
              variant="secondary"
              onClick={handleSaveDraft}
              disabled={saving.value || !from.value}
            >
              {saving.value ? "Saving…" : "Save draft"}
            </Button>
            {savedFlash.value && (
              <span aria-live="polite" class="text-xs text-sg-muted">
                {savedFlash.value}
              </span>
            )}
          </div>
          <Button onClick={handleSend} disabled={sendDisabled}>
            {sending.value ? "Sending…" : "Send"}
          </Button>
        </div>
      </Card>
    </div>
  )
}

export default ComposePage
