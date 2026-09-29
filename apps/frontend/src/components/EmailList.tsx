import type { Email } from '../lib/api';
import { AppLink, Button, EmptyState, IconButton, Loading } from './ui';

interface EmailListProps {
  emails: Email[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  draftFolder: boolean;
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

export function EmailList({
  emails,
  loading,
  hasMore,
  loadingMore,
  draftFolder,
  onToggleStar,
  onToggleRead,
  onLoadMore,
}: EmailListProps) {
  if (loading) {
    return <Loading label="Loading messages…" />;
  }

  if (emails.length === 0) {
    return (
      <EmptyState
        title="No messages"
        body={draftFolder ? 'Drafts you save appear here.' : 'Nothing in this folder yet.'}
      />
    );
  }

  return (
    <div>
      <ul class="overflow-hidden rounded-sg-lg border border-sg-border bg-sg-surface shadow-sg-sm">
        {emails.map((email) => {
          const unread = !email.isRead && !draftFolder;
          const subject = email.subject || '(No subject)';
          const href = draftFolder
            ? `/compose?draft=${email.id}`
            : `/email/${email.id}`;
          return (
            <li
              key={email.id}
              class={`relative flex items-center gap-4 border-b border-sg-border px-4 py-3 transition-colors last:border-b-0 hover:bg-sg-surface-muted ${
                unread ? 'bg-sky-50/60' : ''
              }`}
            >
              <AppLink
                href={href}
                aria-label={`Open “${subject}”`}
                class="absolute inset-0"
              />
              <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sg-primary font-semibold text-white">
                {(email.fromName || email.fromAddress || '?')[0].toUpperCase()}
              </span>
              <div class="pointer-events-none min-w-0 flex-1">
                <div class="flex items-baseline justify-between gap-3">
                  <span class={`truncate text-sm ${unread ? 'font-semibold' : ''} text-sg-text`}>
                    {email.fromName || email.fromAddress}
                  </span>
                  <span class="shrink-0 text-xs text-sg-muted">
                    {formatDate(email.receivedAt)}
                  </span>
                </div>
                <p class={`truncate text-sm ${unread ? 'font-medium' : ''} text-sg-text`}>
                  {subject}
                </p>
                <p class="truncate text-xs text-sg-muted">
                  {email.preview}
                  {email.size ? ` · ${formatSize(email.size)}` : ''}
                </p>
              </div>
              <div class="relative z-10 flex shrink-0 items-center gap-0.5">
                <IconButton
                  label={email.isStarred ? 'Unstar' : 'Star'}
                  class={email.isStarred ? 'text-amber-500' : ''}
                  onClick={() => onToggleStar(email)}
                >
                  {email.isStarred ? '★' : '☆'}
                </IconButton>
                {!draftFolder && (
                  <IconButton
                    label={email.isRead ? 'Mark unread' : 'Mark read'}
                    onClick={() => onToggleRead(email)}
                  >
                    {email.isRead ? '○' : '●'}
                  </IconButton>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <div class="flex justify-center py-4">
          <Button variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  );
}
