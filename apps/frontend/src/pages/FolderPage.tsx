import { useSignal, useSignalEffect } from '@preact/signals';
import { route } from 'preact-router';
import { queryClient } from '@shopg41/ui';
import { api, type Email } from '../lib/api';
import { accounts, loadMailbox, folderByName } from '../lib/mailbox';
import { EmailList } from '../components/EmailList';
import './FolderPage.css';

function resolveName(folder?: string) {
  if (folder) return folder;
  const p = (window.location.pathname || '/').split('?')[0];
  if (p === '/' || p === '') return 'Inbox';
  const seg = p.split('/').pop() || 'Inbox';
  return seg.charAt(0).toUpperCase() + seg.slice(1);
}

function FolderPage({ folder }: { folder?: string }) {
  const label = resolveName(folder);
  const labelSignal = useSignal(label);
  if (labelSignal.value !== label) labelSignal.value = label;
  const isDraftFolder = label.toLowerCase() === 'drafts';

  const emails = useSignal<Email[]>([]);
  const loading = useSignal(true);
  const loadingMore = useSignal(false);
  const hasMore = useSignal(false);

  const load = async (reset: boolean) => {
    const offset = reset ? 0 : emails.value.length;
    const data = await queryClient.fetchQuery({
      queryKey: ['emails', labelSignal.value, offset],
      queryFn: () => api.emails(folderByName(labelSignal.value)?.id, offset, 50),
    });
    emails.value = reset ? data.emails : [...emails.value, ...data.emails];
    hasMore.value = data.emails.length === 50;
  };

  useSignalEffect(() => {
    labelSignal.value;
    loading.value = true;
    loadMailbox()
      .then(() => load(true))
      .catch(() => {})
      .finally(() => {
        loading.value = false;
      });
  });

  const open = (email: Email) => {
    if (isDraftFolder) {
      route(`/compose?draft=${email.id}`);
    } else {
      route(`/email/${email.id}`);
    }
  };

  const toggleStar = async (email: Email) => {
    const next = !email.isStarred;
    await api.patchEmail(email.id, { isStarred: next }).catch(() => {});
    emails.value = emails.value.map((e) => (e.id === email.id ? { ...e, isStarred: next } : e));
  };

  const toggleRead = async (email: Email) => {
    const next = !email.isRead;
    await api.patchEmail(email.id, { isRead: next }).catch(() => {});
    emails.value = emails.value.map((e) => (e.id === email.id ? { ...e, isRead: next } : e));
  };

  const loadMore = async () => {
    loadingMore.value = true;
    await load(false);
    loadingMore.value = false;
  };

  return (
    <div class="folder-page">
      <div class="inbox-header">
        <h2>{label}</h2>
        <span class="count">{emails.value.length} messages</span>
      </div>
      {accounts.value.length === 0 && !loading.value ? (
        <div class="empty-state">
          <p>No email account yet.</p>
          <p>Add a custom domain email in Settings to start using your mailbox.</p>
          <button class="empty-cta" onClick={() => route('/settings')}>Go to Settings</button>
        </div>
      ) : (
        <EmailList
          emails={emails.value}
          loading={loading.value}
          hasMore={hasMore.value}
          loadingMore={loadingMore.value}
          draftFolder={isDraftFolder}
          onOpen={open}
          onToggleStar={toggleStar}
          onToggleRead={toggleRead}
          onLoadMore={loadMore}
        />
      )}
    </div>
  );
}

export default FolderPage;
