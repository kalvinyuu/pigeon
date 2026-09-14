import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { route } from 'preact-router';
import { api, type EmailDetail } from '../lib/api';
import { loadMailbox, folderByName } from '../lib/mailbox';
import './EmailPage.css';

function EmailPage({ id }: { id: string; [key: string]: any }) {
  const detail = useSignal<EmailDetail | null>(null);
  const loading = useSignal(true);
  const error = useSignal('');
  const showHtml = useSignal(false);

  const load = () => {
    loading.value = true;
    error.value = '';
    api
      .email(id)
      .then((d) => {
        detail.value = d;
        showHtml.value = d.text.trim().length === 0 && d.html.trim().length > 0;
      })
      .catch(() => {
        error.value = 'Email not found';
      })
      .finally(() => {
        loading.value = false;
      });
  };

  useEffect(() => {
    load();
    api.patchEmail(id, { isRead: true }).catch(() => {});
    loadMailbox().catch(() => {});
  }, [id]);

  const toggleStar = async () => {
    const d = detail.value;
    if (!d) return;
    const next = !d.email.isStarred;
    await api.patchEmail(id, { isStarred: next }).catch(() => {});
    detail.value = { ...d, email: { ...d.email, isStarred: next } };
  };

  const markUnread = async () => {
    await api.patchEmail(id, { isRead: false }).catch(() => {});
    route('/inbox');
  };

  const handleTrash = async () => {
    const d = detail.value;
    if (!d) return;
    const trash = folderByName('Trash');
    if (trash && d.email.folderId !== trash.id) {
      await api.patchEmail(id, { folderId: trash.id }).catch(() => {});
    } else {
      await api.deleteEmail(id).catch(() => {});
    }
    route('/inbox');
  };

  if (loading.value) {
    return <div class="email-loading">Loading...</div>;
  }

  if (error.value || !detail.value) {
    return <div class="email-error">{error.value || 'Email not found'}</div>;
  }

  const { email, text, html, attachments } = detail.value;

  const formatDate = (dateStr: string) => new Date(dateStr).toLocaleString();
  const initials = (email.fromName || email.fromAddress || '?')[0].toUpperCase();

  const toLabel = email.toAddress ? (
    <div class="email-address-line">
      <span class="address-label">To:</span> <span class="address">{email.toAddress}</span>
    </div>
  ) : null;

  return (
    <div class="email-view">
      <div class="email-actions">
        <a href="/inbox" class="back-btn" onClick={(e) => { e.preventDefault(); route('/inbox'); }}>&larr; Back</a>
        <div class="action-group">
          <button class="action-btn" onClick={() => route(`/compose/${email.id}?mode=reply`)}>↩ Reply</button>
          <button class="action-btn" onClick={() => route(`/compose/${email.id}?mode=forward`)}>↪ Forward</button>
          <button
            class={`action-btn ${email.isStarred ? 'starred' : ''}`}
            onClick={toggleStar}
            title={email.isStarred ? 'Unstar' : 'Star'}
          >
            {email.isStarred ? '★' : '☆'}
          </button>
          <button class="action-btn" onClick={markUnread} title="Mark unread">◻</button>
          <button class="action-btn danger" onClick={handleTrash} title="Move to trash">🗑</button>
        </div>
      </div>
      <div class="email-header">
        <h1>{email.subject || '(No subject)'}</h1>
      </div>
      <div class="email-meta">
        <div class="sender">
          <span class="avatar">{initials}</span>
          <div class="sender-info">
            <span class="name">{email.fromName || email.fromAddress}</span>
            <span class="address">&lt;{email.fromAddress}&gt;</span>
            {toLabel}
          </div>
        </div>
        <span class="date">{formatDate(email.receivedAt)}</span>
      </div>
      {attachments.length > 0 && (
        <div class="attachments">
          {attachments.map((att) => (
            <a
              key={att.id}
              class="attachment"
              href={api.attachmentUrl(email.id, att.id)}
              download={att.filename}
            >
              <span class="attachment-icon">📎</span>
              <span class="attachment-name">{att.filename}</span>
              <span class="attachment-size">
                {att.size ? `${(att.size / 1024).toFixed(1)} KB` : ''}
              </span>
            </a>
          ))}
        </div>
      )}
      {html && text.trim().length > 0 && (
        <button class="html-toggle" onClick={() => (showHtml.value = !showHtml.value)}>
          {showHtml.value ? 'Show plain text' : 'Show HTML'}
        </button>
      )}
      <div class="email-body">
        {showHtml.value && html ? (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <pre>{text || email.preview || '(No body)'}</pre>
        )}
      </div>
    </div>
  );
}

export default EmailPage;
