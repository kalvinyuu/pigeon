import { useSignal, useSignalEffect } from '@preact/signals';
import { route } from 'preact-router';
import { api, type Email } from '../lib/api';
import { searchQuery } from '../lib/search';
import { EmailList } from '../components/EmailList';
import './FolderPage.css';

function SearchPage() {
  const emails = useSignal<Email[]>([]);
  const loading = useSignal(false);

  useSignalEffect(() => {
    const q = searchQuery.value.trim();
    if (!q) {
      emails.value = [];
      return;
    }
    loading.value = true;
    api
      .search(q)
      .then((data) => (emails.value = data.emails || []))
      .catch(() => (emails.value = []))
      .finally(() => (loading.value = false));
  });

  const open = (email: Email) => {
    route(`/email/${email.id}`);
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

  return (
    <div class="folder-page">
      <div class="inbox-header">
        <h2>Search</h2>
        {searchQuery.value.trim() && <span class="count">“{searchQuery.value.trim()}” — {emails.value.length} results</span>}
      </div>
      {!searchQuery.value.trim() ? (
        <div class="empty-state">
          <p>Type a query in the search box to find mail.</p>
        </div>
      ) : (
        <EmailList
          emails={emails.value}
          loading={loading.value}
          hasMore={false}
          loadingMore={false}
          draftFolder={false}
          onOpen={open}
          onToggleStar={toggleStar}
          onToggleRead={toggleRead}
          onLoadMore={() => {}}
        />
      )}
    </div>
  );
}

export default SearchPage;
