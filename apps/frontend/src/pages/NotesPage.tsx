import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { route } from 'preact-router';
import { api, type Email } from '../lib/api';
import { accounts, loadMailbox } from '../lib/mailbox';
import './FolderPage.css';

function NotesPage() {
  const notes = useSignal<Email[]>([]);
  const loading = useSignal(true);
  const showEditor = useSignal(false);
  const title = useSignal('');
  const body = useSignal('');

  const loadNotes = async () => {
    try {
      const data = await api.notes();
      notes.value = data;
    } catch (e) {
      console.error('Failed to load notes:', e);
    } finally {
      loading.value = false;
    }
  };

  useEffect(() => {
    loadNotes();
    loadMailbox().catch(() => {});
  }, []);

  const getFrom = () => {
    if (accounts.value.length > 0) return accounts.value[0].email;
    return '';
  };

  const createNote = async () => {
    if (!title.value.trim()) return;
    try {
      await api.createNote({
        from: getFrom(),
        title: title.value.trim(),
        text: body.value,
      });
      title.value = '';
      body.value = '';
      showEditor.value = false;
      await loadNotes();
    } catch (e: any) {
      alert(e.message || 'Failed to create note');
      console.error('Failed to create note:', e);
    }
  };

  const openNote = (note: Email) => {
    route(`/email/${note.id}`);
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <div class="notes-page">
      <div class="notes-header">
        <h2>Notes</h2>
        <button class="compose-btn" onClick={() => showEditor.value = !showEditor.value}>
          {showEditor.value ? 'Cancel' : '+ New Note'}
        </button>
      </div>

      {showEditor.value && (
        <div class="note-editor">
          <input
            type="text"
            class="note-title-input"
            placeholder="Note title..."
            value={title}
            onInput={(e) => title.value = (e.target as HTMLInputElement).value}
            autoFocus
          />
          <textarea
            class="note-body-input"
            placeholder="Write your note..."
            value={body}
            rows={6}
            onInput={(e) => body.value = (e.target as HTMLTextAreaElement).value}
          />
          <div class="note-editor-actions">
            <button class="compose-btn" onClick={createNote} disabled={!title.value.trim()}>
              Save Note
            </button>
          </div>
        </div>
      )}

      {loading.value ? (
        <div class="loading-state">Loading notes...</div>
      ) : notes.value.length === 0 ? (
        <div class="empty-state">
          <p>No notes yet. Create your first note!</p>
        </div>
      ) : (
        <div class="notes-grid">
          {notes.value.map((note) => (
            <div key={note.id} class="note-card" onClick={() => openNote(note)}>
              <h3 class="note-card-title">{note.subject || 'Untitled'}</h3>
              <p class="note-card-preview">{note.preview}</p>
              <span class="note-card-time">{formatDate(note.receivedAt)}</span>
            </div>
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
          color: #1a1a2e;
        }
        .compose-btn {
          background: #4ade80;
          color: #1a1a2e;
          border: none;
          padding: 10px 20px;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          font-size: 14px;
        }
        .compose-btn:disabled {
          opacity: 0.5;
          cursor: default;
        }
        .note-editor {
          background: white;
          border: 1px solid #e5e7eb;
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
          color: #1a1a2e;
        }
        .note-title-input::placeholder {
          color: #9ca3af;
        }
        .note-body-input {
          width: 100%;
          border: none;
          font-size: 14px;
          resize: none;
          outline: none;
          color: #374151;
          line-height: 1.6;
          font-family: inherit;
        }
        .note-body-input::placeholder {
          color: #9ca3af;
        }
        .note-editor-actions {
          display: flex;
          justify-content: flex-end;
          margin-top: 12px;
          padding-top: 12px;
          border-top: 1px solid #f3f4f6;
        }
        .notes-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
          gap: 16px;
        }
        .note-card {
          background: white;
          border: 1px solid #e5e7eb;
          border-radius: 10px;
          padding: 16px;
          cursor: pointer;
          transition: box-shadow 0.15s, border-color 0.15s;
        }
        .note-card:hover {
          box-shadow: 0 2px 8px rgba(0,0,0,0.08);
          border-color: #d1d5db;
        }
        .note-card-title {
          margin: 0 0 8px 0;
          font-size: 15px;
          color: #1a1a2e;
        }
        .note-card-preview {
          margin: 0 0 10px 0;
          font-size: 13px;
          color: #6b7280;
          line-height: 1.5;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .note-card-time {
          font-size: 12px;
          color: #9ca3af;
        }
        .loading-state, .empty-state {
          text-align: center;
          padding: 48px 0;
          color: #9ca3af;
          font-size: 15px;
        }
      `}</style>
    </div>
  );
}

export default NotesPage;
