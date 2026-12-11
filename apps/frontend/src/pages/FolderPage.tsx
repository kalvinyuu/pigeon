import { useSignal, useSignalEffect } from "@preact/signals"
import { route } from "preact-router"
import { queryClient } from "@shopg41/ui"
import { api, type Email } from "../lib/api"
import { accounts, activeAccount, loadMailbox, folderByName } from "../lib/mailbox"
import { EmailList } from "../components/EmailList"
import { Button, EmptyState, PageHeader } from "../components/ui"

function resolveName(folder?: string) {
  if (folder) return folder
  const p = (window.location.pathname || "/").split("?")[0]
  if (p === "/" || p === "") return "Inbox"
  const seg = p.split("/").pop() || "Inbox"
  return seg.charAt(0).toUpperCase() + seg.slice(1)
}

function FolderPage({ folder }: { folder?: string }) {
  const label = resolveName(folder)
  const labelSignal = useSignal(label)
  if (labelSignal.value !== label) labelSignal.value = label
  const isDraftFolder = label.toLowerCase() === "drafts"

  const emails = useSignal<Email[]>([])
  const loading = useSignal(true)
  const loadingMore = useSignal(false)
  const hasMore = useSignal(false)

  const load = async (reset: boolean) => {
    const offset = reset ? 0 : emails.value.length
    const data = await queryClient.fetchQuery({
      queryKey: ["emails", activeAccount.value?.id ?? "", labelSignal.value, offset],
      staleTime: 0,
      queryFn: () => api.emails(folderByName(labelSignal.value)?.id, offset, 50),
    })
    emails.value = (() => {
      const seen = new Set<string>()
      const merged = (reset ? data.emails : [...emails.value, ...data.emails]).filter((e) => {
        if (seen.has(e.id)) return false
        seen.add(e.id)
        return true
      })
      // The API already sorts newest-first; this keeps paging and any older
      // row that missed a timestamp from flipping the order.
      return merged.sort(
        (a, b) => (Date.parse(b.receivedAt) || 0) - (Date.parse(a.receivedAt) || 0),
      )
    })()
    hasMore.value = data.emails.length === 50
  }

  useSignalEffect(() => {
    const labelValue = labelSignal.value
    const accountId = activeAccount.value?.id
    loading.value = true
    loadMailbox()
      .then(() => {
        if (labelSignal.value !== labelValue || activeAccount.value?.id !== accountId) return
        return load(true)
      })
      .catch(() => {})
      .finally(() => {
        loading.value = false
      })
  })

  const toggleStar = async (email: Email) => {
    const next = !email.isStarred
    await api.patchEmail(email.id, { isStarred: next }).catch(() => {})
    emails.value = emails.value.map((e) => (e.id === email.id ? { ...e, isStarred: next } : e))
  }

  const toggleRead = async (email: Email) => {
    const next = !email.isRead
    await api.patchEmail(email.id, { isRead: next }).catch(() => {})
    emails.value = emails.value.map((e) => (e.id === email.id ? { ...e, isRead: next } : e))
  }

  const loadMore = async () => {
    loadingMore.value = true
    await load(false)
    loadingMore.value = false
  }

  const count = emails.value.length

  return (
    <div class="mx-auto max-w-3xl px-6 py-8">
      <PageHeader
        title={label}
        meta={count > 0 ? `${count} message${count === 1 ? "" : "s"}` : undefined}
      />
      {accounts.value.length === 0 && !loading.value ? (
        <EmptyState
          title="No mailbox yet"
          body="Add a custom domain email in Settings to start using your mailbox."
          action={<Button onClick={() => route("/settings")}>Open Settings</Button>}
        />
      ) : (
        <EmailList
          emails={emails.value}
          loading={loading.value}
          hasMore={hasMore.value}
          loadingMore={loadingMore.value}
          draftFolder={isDraftFolder}
          onToggleStar={toggleStar}
          onToggleRead={toggleRead}
          onLoadMore={loadMore}
        />
      )}
    </div>
  )
}

export default FolderPage
