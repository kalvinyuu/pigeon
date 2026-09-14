import type { Email } from '../lib/api';
import './EmailList.css';

interface EmailListProps {
  emails: Email[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  draftFolder: boolean;
  onOpen: (email: Email) => void;
  onToggleStar: (email: Email) => void;
  onToggleRead: (email: Email) => void;
  onLoadMore: () => void;
}

function formatDate(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatSize(bytes: number) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EmailList({ emails, loading, hasMore, loadingMore, draftFolder, onOpen, onToggleStar, onToggleRead, onLoadMore }: EmailListProps) {
  if (loading) {
    return <div class="inbox-loading">Loading...</div>;
  }

  if (emails.length === 0) {
    return (
      <div class="empty-state">
        <p>No messages</p>
      </div>
    );
  }

  return (
    <div>
      <div class="email-list">
        {emails.map((email) => (
          <div
            key={email.id}
            class={`email-item ${email.isRead ? '' : 'unread'}`}
            onClick={() => onOpen(email)}
          >
            <div class="email-avatar">
              {(email.fromName || email.fromAddress || '?')[0].toUpperCase()}
            </div>
            <div class="email-content">
              <div class="email-header">
                <span class="from">{email.fromName || email.fromAddress}</span>
                <span class="date">{formatDate(email.receivedAt)}</span>
              </div>
              <div class="subject">{email.subject || '(No subject)'}</div>
              <div class="preview">
                {email.preview}
                {email.size ? <span class="email-size"> · {formatSize(email.size)}</span> : null}
              </div>
            </div>
            <div class="email-actions">
              <button
                class={`action-btn ${email.isStarred ? 'starred' : ''}`}
                title={email.isStarred ? 'Unstar' : 'Star'}
                onClick={(e) => { e.stopPropagation(); onToggleStar(email); }}
              >
                {email.isStarred ? '★' : '☆'}
              </button>
              {!draftFolder && (
                <button
                  class="action-btn"
                  title={email.isRead ? 'Mark unread' : 'Mark read'}
                  onClick={(e) => { e.stopPropagation(); onToggleRead(email); }}
                >
                  {email.isRead ? '◻' : '●'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {hasMore && (
        <div class="load-more-wrap">
          <button class="load-more" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading...' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
