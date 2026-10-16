import { useSignal, useSignalEffect } from "@preact/signals"
import { api, type Email } from "../lib/api"
import { searchQuery } from "../lib/search"
import { EmailList } from "../components/EmailList"
import { EmptyState, PageHeader } from "../components/ui"

function SearchPage() {
  const emails = useSignal<Email[]>([])
  const loading = useSignal(false)

  useSignalEffect(() => {
    const q = searchQuery.value.trim()
    if (!q) {
      emails.value = []
      return
    }
    loading.value = true
    api
      .search(q)
      .then((data) => (emails.value = data.emails || []))
      .catch(() => (emails.value = []))
      .finally(() => (loading.value = false))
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

  const q = searchQuery.value.trim()

  return (
    <div class="mx-auto max-w-3xl px-6 py-8">
      <PageHeader
        title="Search"
        meta={
          q
            ? `“${q}” — ${emails.value.length} result${emails.value.length === 1 ? "" : "s"}`
            : undefined
        }
      />
      {!q ? (
        <EmptyState
          title="Search your mail"
          body="Type a query in the search box in the sidebar."
        />
      ) : (
        <EmailList
          emails={emails.value}
          loading={loading.value}
          hasMore={false}
          loadingMore={false}
          draftFolder={false}
          onToggleStar={toggleStar}
          onToggleRead={toggleRead}
          onLoadMore={() => {}}
        />
      )}
    </div>
  )
}

export default SearchPage
