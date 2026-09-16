import { useSignal, useSignalEffect } from '@preact/signals';
import { route } from 'preact-router';
import { queryClient } from '@shopg41/ui';
import { api } from '../lib/api';
import { accounts, loadMailbox } from '../lib/mailbox';
import './Compose.css';

function getQuery() {
  return new URLSearchParams(window.location.search);
}

const quoteText = (text: string) =>
  (text || '').split('\n').map((line) => `> ${line}`).join('\n');

function ComposePage({ replyTo }: { replyTo?: string; [key: string]: any }) {
  const from = useSignal('');
  const to = useSignal('');
  const cc = useSignal('');
  const bcc = useSignal('');
  const subject = useSignal('');
  const body = useSignal('');
  const sending = useSignal(false);
  const saving = useSignal(false);
  const draftId = useSignal('');
  const savedFlash = useSignal('');

  const mode = getQuery().get('mode');
  const draftParam = getQuery().get('draft');

  const replyToSignal = useSignal(replyTo);
  const modeSignal = useSignal(mode);
  const draftParamSignal = useSignal(draftParam);
  if (replyToSignal.value !== replyTo) replyToSignal.value = replyTo;
  if (modeSignal.value !== mode) modeSignal.value = mode;
  if (draftParamSignal.value !== draftParam) draftParamSignal.value = draftParam;

  useSignalEffect(() => {
    const draftParam = draftParamSignal.value;
    const replyTo = replyToSignal.value;
    const mode = modeSignal.value;

    draftId.value = '';
    savedFlash.value = '';
    to.value = '';
    cc.value = '';
    bcc.value = '';
    subject.value = '';
    body.value = '';

    loadMailbox().then(async () => {
      if (!from.value && accounts.value.length > 0) {
        from.value = accounts.value[0].email;
      }

      if (draftParam) {
        try {
          const d = await queryClient.fetchQuery({
            queryKey: ['email', draftParam],
            queryFn: () => api.email(draftParam),
          });
          draftId.value = draftParam;
          from.value = d.email.fromAddress || from.value;
          to.value = d.email.toAddress || '';
          cc.value = d.email.cc || '';
          bcc.value = d.email.bcc || '';
          subject.value = d.email.subject || '';
          body.value = d.text;
        } catch {}
        return;
      }

      if (replyTo && mode) {
        try {
          const d = await queryClient.fetchQuery({
            queryKey: ['email', replyTo],
            queryFn: () => api.email(replyTo),
          });
          const e = d.email;
          const date = e.receivedAt ? new Date(e.receivedAt).toLocaleString() : '';
          const sender = e.fromName ? `${e.fromName} <${e.fromAddress}>` : e.fromAddress;

          if (mode === 'reply') {
            to.value = e.fromAddress;
            subject.value = /^re:/i.test(e.subject || '') ? e.subject || '' : `Re: ${e.subject || ''}`;
            body.value = `\n\nOn ${date}, ${sender} wrote:\n\n${quoteText(d.text)}`;
          } else if (mode === 'forward') {
            subject.value = /^fwd:/i.test(e.subject || '') ? e.subject || '' : `Fwd: ${e.subject || ''}`;
            body.value =
              `\n\n---------- Forwarded message ----------\n` +
              `From: ${sender}\nDate: ${date}\nSubject: ${e.subject || ''}\nTo: ${e.toAddress || ''}\n\n${d.text}`;
          }
        } catch {}
      }
    });
  });

  const handleSend = async () => {
    if (!to.value.trim() || !subject.value.trim() || !from.value) return;
    sending.value = true;
    try {
      const res = await api.send({
        from: from.value,
        to: to.value.split(',').map((e) => e.trim()).filter(Boolean),
        cc: cc.value.split(',').map((e) => e.trim()).filter(Boolean),
        bcc: bcc.value.split(',').map((e) => e.trim()).filter(Boolean),
        subject: subject.value.trim(),
        text: body.value,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to send');
      }
      if (draftId.value) {
        await api.deleteEmail(draftId.value).catch(() => {});
      }
      route('/sent');
    } catch (err: any) {
      alert(err.message || 'Failed to send');
      sending.value = false;
    }
  };

  const handleSaveDraft = async () => {
    if (!from.value) return;
    saving.value = true;
    const payload = {
      from: from.value,
      to: to.value,
      cc: cc.value,
      bcc: bcc.value,
      subject: subject.value,
      text: body.value,
    };
    try {
      if (draftId.value) {
        await api.updateDraft(draftId.value, payload);
      } else {
        const res = await api.createDraft(payload);
        draftId.value = res.id;
      }
      savedFlash.value = 'Draft saved';
      setTimeout(() => (savedFlash.value = ''), 2000);
    } catch (err: any) {
      alert(err.message || 'Failed to save draft');
    } finally {
      saving.value = false;
    }
  };

  const fromField =
    accounts.value.length > 1 ? (
      <select
        value={from}
        onInput={(e) => (from.value = (e.target as HTMLSelectElement).value)}
        class="from-select"
      >
        {accounts.value.map((a) => (
          <option value={a.email} key={a.id}>{a.email}</option>
        ))}
      </select>
    ) : (
      <input
        type="text"
        value={from}
        onInput={(e) => (from.value = (e.target as HTMLInputElement).value)}
        placeholder="you@yourdomain.com"
      />
    );

  return (
    <div class="compose">
      <div class="compose-header">
        <h2>New Message</h2>
      </div>
      <div class="compose-form">
        <div class="form-row">
          <label>From:</label>
          {fromField}
        </div>
        <div class="form-row">
          <label>To:</label>
          <input
            type="text"
            value={to}
            onInput={(e) => (to.value = (e.target as HTMLInputElement).value)}
            placeholder="Recipients"
          />
        </div>
        <div class="form-row">
          <label>Cc:</label>
          <input
            type="text"
            value={cc}
            onInput={(e) => (cc.value = (e.target as HTMLInputElement).value)}
            placeholder=""
          />
        </div>
        <div class="form-row">
          <label>Bcc:</label>
          <input
            type="text"
            value={bcc}
            onInput={(e) => (bcc.value = (e.target as HTMLInputElement).value)}
            placeholder=""
          />
        </div>
        <div class="form-row">
          <label>Subject:</label>
          <input
            type="text"
            value={subject}
            onInput={(e) => (subject.value = (e.target as HTMLInputElement).value)}
            placeholder="Subject"
          />
        </div>
        <textarea
          value={body}
          onInput={(e) => (body.value = (e.target as HTMLTextAreaElement).value)}
          placeholder="Write your message..."
          class="compose-body"
        />
        <div class="compose-actions">
          <div class="compose-action-left">
            <button
              onClick={handleSaveDraft}
              disabled={saving.value || !from.value}
              class="draft-btn"
            >
              {saving.value ? 'Saving...' : 'Save draft'}
            </button>
            {savedFlash.value && <span class="saved-flash">{savedFlash.value}</span>}
          </div>
          <button
            onClick={handleSend}
            disabled={sending.value || !to.value.trim() || !subject.value.trim() || !from.value}
            class="send-btn"
          >
            {sending.value ? 'Sending...' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ComposePage;
