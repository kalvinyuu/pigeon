import { useSignal, useSignalEffect, useComputed } from "@preact/signals"
import { route } from "preact-router"
import { queryClient, useQuery } from "@shopg41/ui"
import DOMPurify from "dompurify"
import { api } from "../lib/api"
import { loadMailbox, folderByName } from "../lib/mailbox"
import { AppLink, Button, EmptyState, IconButton, Loading } from "../components/ui"

const HTML_SANITIZE = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [
    "style",
    "form",
    "input",
    "textarea",
    "select",
    "button",
    "iframe",
    "object",
    "embed",
    "link",
    "meta",
    "base",
  ],
}

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank")
    node.setAttribute("rel", "noopener noreferrer")
  }
})

function EmailPage({ id }: { id: string; [key: string]: any }) {
  const idSignal = useSignal(id)
  if (idSignal.value !== id) idSignal.value = id

  const showHtml = useSignal(false)

  const detailQuery = useQuery(() => ({
    queryKey: ["email", idSignal.value],
    staleTime: 0,
    queryFn: () => api.email(idSignal.value),
  }))
  const detail = detailQuery.data
  const loading = detailQuery.isLoading
  const error = useComputed(() => (detailQuery.error.value ? "Email not found" : ""))
  const safeHtml = useComputed(() => {
    const raw = detail.value?.html ?? ""
    return raw ? DOMPurify.sanitize(raw, HTML_SANITIZE) : ""
  })

  useSignalEffect(() => {
    const d = detailQuery.data.value
    if (d) showHtml.value = d.text.trim().length === 0 && d.html.trim().length > 0
  })

  useSignalEffect(() => {
    api.patchEmail(idSignal.value, { isRead: true }).catch(() => {})
    loadMailbox(true).catch(() => {})
  })

  const toggleStar = async () => {
    const d = detail.value
    if (!d) return
    const next = !d.email.isStarred
    await api.patchEmail(idSignal.value, { isStarred: next }).catch(() => {})
    queryClient.setQueryData(["email", idSignal.value], {
      ...d,
      email: { ...d.email, isStarred: next },
    })
  }

  const markUnread = async () => {
    await api.patchEmail(idSignal.value, { isRead: false }).catch(() => {})
    route("/inbox")
  }

  const handleTrash = async () => {
    const d = detail.value
    if (!d) return
    const trash = folderByName("Trash")
    if (trash && d.email.folderId !== trash.id) {
      await api.patchEmail(idSignal.value, { folderId: trash.id }).catch(() => {})
    } else {
      await api.deleteEmail(idSignal.value).catch(() => {})
    }
    route("/inbox")
  }

  if (loading.value) {
    return (
      <div class="mx-auto max-w-3xl px-6 py-8">
        <Loading label="Opening message…" />
      </div>
    )
  }

  if (error.value || !detail.value) {
    return (
      <div class="mx-auto max-w-3xl px-6 py-8">
        <EmptyState
          title={error.value || "Email not found"}
          body="It may have been deleted or moved."
          action={<Button onClick={() => route("/inbox")}>Back to Inbox</Button>}
        />
      </div>
    )
  }

  const { email, text, html, attachments } = detail.value

  const formatDate = (dateStr: string) =>
    new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(dateStr))
  const initials = (email.fromName || email.fromAddress || "?")[0].toUpperCase()

  return (
    <div class="mx-auto max-w-3xl px-6 py-8">
      <div class="mb-6 flex flex-wrap items-center gap-2">
        <AppLink href="/inbox" class="text-sm text-sg-muted transition-colors hover:text-sg-text">
          ← Inbox
        </AppLink>
        <div class="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => route(`/compose/${email.id}?mode=reply`)}>
            Reply
          </Button>
          <Button variant="secondary" onClick={() => route(`/compose/${email.id}?mode=forward`)}>
            Forward
          </Button>
          <IconButton
            label={email.isStarred ? "Unstar" : "Star"}
            class={email.isStarred ? "text-amber-500" : ""}
            onClick={toggleStar}
          >
            {email.isStarred ? "★" : "☆"}
          </IconButton>
          <IconButton label="Mark unread" onClick={markUnread}>
            ●
          </IconButton>
          <Button variant="danger" onClick={handleTrash}>
            Delete
          </Button>
        </div>
      </div>

      <h1 class="text-2xl font-semibold tracking-tight text-sg-text">
        {email.subject || "(No subject)"}
      </h1>

      <div class="mt-4 flex items-center gap-3 border-b border-sg-border pb-5">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-sg-border bg-sg-surface-muted font-medium text-sg-muted">
          {initials}
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium text-sg-text">
            {email.fromName || email.fromAddress}
          </p>
          <p class="truncate text-xs text-sg-muted">
            {email.fromAddress}
            {email.toAddress ? ` → ${email.toAddress}` : ""}
          </p>
        </div>
        <span class="shrink-0 text-xs text-sg-muted">{formatDate(email.receivedAt)}</span>
      </div>

      {attachments.length > 0 && (
        <div class="mt-5 space-y-2">
          {attachments.map((att) => (
            <a
              key={att.id}
              class="flex items-center gap-3 rounded-sg-md border border-sg-border bg-sg-surface px-3 py-2 text-sm transition-colors hover:bg-sg-surface-muted"
              href={api.attachmentUrl(email.id, att.id)}
              download={att.filename}
            >
              <span class="min-w-0 flex-1 truncate text-sg-text">{att.filename}</span>
              <span class="shrink-0 text-xs text-sg-muted">
                {att.size ? `${(att.size / 1024).toFixed(1)} KB` : ""}
              </span>
              <span class="shrink-0 text-xs text-sg-primary">Download</span>
            </a>
          ))}
        </div>
      )}

      {html && text.trim().length > 0 && (
        <div class="mt-5">
          <Button variant="secondary" onClick={() => (showHtml.value = !showHtml.value)}>
            {showHtml.value ? "Show plain text" : "Show HTML"}
          </Button>
        </div>
      )}

      <div class="mt-6 text-[15px] leading-relaxed break-words text-sg-text">
        {showHtml.value && html ? (
          <div dangerouslySetInnerHTML={{ __html: safeHtml.value }} />
        ) : (
          <pre class="font-sans whitespace-pre-wrap">{text || email.preview || "(No body)"}</pre>
        )}
      </div>
    </div>
  )
}

export default EmailPage
