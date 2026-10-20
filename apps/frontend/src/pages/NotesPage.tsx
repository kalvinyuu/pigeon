import { useSignal, useSignalEffect, useComputed } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type Email } from "../lib/api"
import { accounts, activeAccount, loadMailbox } from "../lib/mailbox"
import { AppLink, Button } from "../components/ui"

function NotesPage() {
  const showEditor = useSignal(false)
  const title = useSignal("")
  const body = useSignal("")
  const saving = useSignal(false)
  const formError = useSignal("")

  const notesQuery = useQuery<Email[]>(() => ({
    queryKey: ["notes"],
    staleTime: 0,
    queryFn: () => api.notes(),
  }))
  const notes = useComputed(() => notesQuery.data.value ?? [])
  const loading = useComputed(() => notesQuery.isLoading.value)

  useSignalEffect(() => {
    loadMailbox().catch(() => {})
  })

  const getFrom = () => activeAccount.value?.email ?? accounts.value[0]?.email ?? ""

  const createNote = async () => {
    if (!title.value.trim() || saving.value) return
    saving.value = true
    formError.value = ""
    try {
      await api.createNote({
        from: getFrom(),
        title: title.value.trim(),
        text: body.value,
      })
      title.value = ""
      body.value = ""
      showEditor.value = false
      await queryClient.invalidateQueries({ queryKey: ["notes"] })
    } catch (e: any) {
      formError.value =
        e.message || "Could not save this note. Check your connection and try again."
      console.error("Failed to create note:", e)
    } finally {
      saving.value = false
    }
  }

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr)
    const now = new Date()
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" })
  }

  return (
    <div class="notes-page">
      <div class="notes-header">
        <h2>Notes</h2>
        <Button variant="secondary" onClick={() => (showEditor.value = !showEditor.value)}>
          {showEditor.value ? "Cancel" : "New note"}
        </Button>
      </div>

      {showEditor.value && (
        <div class="note-editor">
          <input
            type="text"
            class="note-title-input"
            aria-label="Note title"
            placeholder="Note title…"
            value={title}
            onInput={(e) => (title.value = (e.target as HTMLInputElement).value)}
            autoFocus
          />
          <textarea
            class="note-body-input"
            aria-label="Note body"
            placeholder="Write your note…"
            value={body}
            rows={6}
            onInput={(e) => (body.value = (e.target as HTMLTextAreaElement).value)}
          />
          <div class="note-editor-actions">
            {formError.value && (
              <p class="note-form-error" role="alert">
                {formError.value}
              </p>
            )}
            <Button
              onClick={createNote}
              disabled={!title.value.trim() || saving.value}
              aria-busy={saving.value}
            >
              {saving.value ? "Saving…" : "Save note"}
            </Button>
          </div>
        </div>
      )}

      {loading.value ? (
        <div class="loading-state">Loading notes…</div>
      ) : notes.value.length === 0 ? (
        <div class="empty-state">
          <p>No notes yet. Create your first note!</p>
        </div>
      ) : (
        <div class="notes-grid">
          {notes.value.map((note) => (
            <AppLink key={note.id} class="note-card" href={`/email/${note.id}`}>
              <h3 class="note-card-title">{note.subject || "Untitled"}</h3>
              <p class="note-card-preview">{note.preview}</p>
              <span class="note-card-time">{formatDate(note.receivedAt)}</span>
            </AppLink>
          ))}
        </div>
      )}

      <style>{`
        .notes-page {
          max-width: 900px;
          margin: 0 auto;
          padding: 24px;
        }
        .notes-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
        }
        .notes-header h2 {
          margin: 0;
          font-size: 24px;
          color: var(--sg-color-text);
        }
        .note-editor {
          background: var(--sg-color-surface);
          border: 1px solid var(--sg-color-border);
          border-radius: 12px;
          padding: 20px;
          margin-bottom: 24px;
        }
        .note-title-input {
          width: 100%;
          border: none;
          font-size: 20px;
          font-weight: 600;
          padding: 8px 0;
          margin-bottom: 12px;
          outline: none;
          color: var(--sg-color-text);
        }
        .note-title-input::placeholder {
          color: var(--sg-color-text-muted);
        }
        .note-body-input {
          width: 100%;
          border: none;
          font-size: 14px;
          resize: none;
          outline: none;
          color: var(--sg-color-text);
          line-height: 1.6;
          font-family: inherit;
        }
        .note-body-input::placeholder {
          color: var(--sg-color-text-muted);
        }
        .note-editor-actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 12px;
          margin-top: 12px;
          padding-top: 12px;
          border-top: 1px solid var(--sg-color-border);
        }
        .note-form-error {
          margin: 0 auto 0 0;
          font-size: 13px;
          color: var(--sg-color-danger);
        }
        .notes-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
          gap: 16px;
        }
        .note-card {
          display: block;
          width: 100%;
          text-align: left;
          font: inherit;
          background: var(--sg-color-surface);
          border: 1px solid var(--sg-color-border);
          border-radius: 10px;
          padding: 16px;
          cursor: pointer;
          transition: box-shadow 0.15s, border-color 0.15s;
        }
        .note-card:hover {
          box-shadow: 0 2px 8px rgba(0,0,0,0.08);
          border-color: var(--sg-color-border-strong);
        }
        .note-card-title {
          margin: 0 0 8px 0;
          font-size: 15px;
          color: var(--sg-color-text);
        }
        .note-card-preview {
          margin: 0 0 10px 0;
          font-size: 13px;
          color: var(--sg-color-text-muted);
          line-height: 1.5;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .note-card-time {
          font-size: 12px;
          color: var(--sg-color-text-muted);
        }
        .loading-state, .empty-state {
          text-align: center;
          padding: 48px 0;
          color: var(--sg-color-text-muted);
          font-size: 15px;
        }
      `}</style>
    </div>
  )
}

export default NotesPage
