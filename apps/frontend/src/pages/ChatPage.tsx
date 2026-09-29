import { useSignal, useSignalEffect, useComputed } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { queryClient, useQuery } from '@shopg41/ui';
import { api, type Thread, type ThreadMessage, type EmailAccount } from '../lib/api';
import { accounts, loadMailbox } from '../lib/mailbox';
import { user } from '../stores/auth';
import './Chat.css';

function ChatPage() {
  const selectedThread = useSignal<string | null>(null);
  const newMessage = useSignal('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const threadsQuery = useQuery<Thread[]>(() => ({
    queryKey: ['threads'],
    queryFn: () => api.threads(),
  }));
  const threads = useComputed(() => threadsQuery.data.value ?? []);

  const messagesQuery = useQuery<ThreadMessage[]>(() => ({
    queryKey: ['thread-messages', selectedThread.value],
    queryFn: () => api.threadMessages(selectedThread.value!),
    enabled: !!selectedThread.value,
  }));
  const messages = useComputed(() => messagesQuery.data.value ?? []);

  useSignalEffect(() => {
    loadMailbox().catch(() => {});
  });

  useSignalEffect(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    if (selectedThread.value) {
      pollingRef.current = setInterval(() => {
        messagesQuery.refetch();
      }, 5000);
    }
    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  });

  useSignalEffect(() => {
    if (messages.value.length > 0) {
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 0);
    }
  });

  const getReplyAddress = (thread: Thread): string => {
    const userEmails = accounts.value.map((a: EmailAccount) => a.email.toLowerCase());
    if (userEmails.includes(thread.toAddress.toLowerCase())) {
      return thread.fromAddress;
    }
    return thread.toAddress;
  };

  const getFromAddress = (): string => {
    if (accounts.value.length > 0) return accounts.value[0].email;
    return user.value?.email || '';
  };

  const selectThread = (threadId: string) => {
    selectedThread.value = threadId;
    newMessage.value = '';
  };

  const sendReply = async () => {
    if (!newMessage.value.trim() || !selectedThread.value) return;

    const thread = threads.value.find((t) => t.threadId === selectedThread.value);
    if (!thread) return;

    const from = getFromAddress();
    const to = getReplyAddress(thread);
    const subject = thread.subject.startsWith('Re:') ? thread.subject : `Re: ${thread.subject}`;
    const content = newMessage.value;

    try {
      await api.reply({
        from,
        to,
        subject,
        text: content,
        threadId: thread.threadId,
      });
      newMessage.value = '';
      await queryClient.invalidateQueries({ queryKey: ['thread-messages', selectedThread.value] });
      await queryClient.invalidateQueries({ queryKey: ['threads'] });
    } catch (e) {
      console.error('Failed to send reply:', e);
    }
  };

  const formatTime = (dateStr: string) =>
    new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return formatTime(dateStr);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + formatTime(dateStr);
  };

  const getParticipantLabel = (thread: Thread): string => {
    const userEmails = accounts.value.map((a: EmailAccount) => a.email.toLowerCase());
    if (userEmails.includes(thread.toAddress.toLowerCase())) {
      return thread.fromName || thread.fromAddress;
    }
    return thread.toName || thread.toAddress;
  };

  const activeThread = threads.value.find((t) => t.threadId === selectedThread.value);

  return (
    <div class="chat-page">
      <div class="chat-sidebar">
        <div class="chat-sidebar-header">
          <h3>Threads</h3>
        </div>
        <div class="channel-list">
          {threads.value.map((thread) => (
            <button
              type="button"
              key={thread.threadId}
              class={`channel-item ${selectedThread.value === thread.threadId ? 'active' : ''}`}
              onClick={() => selectThread(thread.threadId)}
            >
              <span class="thread-label">#</span>
              <span class="thread-info">
                <span class="thread-name">
                  {getParticipantLabel(thread)}
                  {!thread.isRead && <span class="unread-dot" />}
                </span>
                <span class="thread-preview">{thread.subject}</span>
              </span>
              <span class="thread-time">{formatTime(thread.lastReceivedAt)}</span>
            </button>
          ))}
          {threads.value.length === 0 && (
            <div class="no-channels">No email threads yet. Start a conversation!</div>
          )}
        </div>
      </div>
      <div class="chat-main">
        {activeThread ? (
          <>
            <div class="chat-header">
              <h3>{activeThread.subject}</h3>
              <p class="channel-description">
                {getParticipantLabel(activeThread)} — {activeThread.messageCount} messages
              </p>
            </div>
            <div class="messages-container">
              {messages.value.map((msg) => {
                const isOwn = accounts.value.some(
                  (a: EmailAccount) => a.email.toLowerCase() === msg.fromAddress?.toLowerCase(),
                );
                return (
                  <div key={msg.id} class={`message ${isOwn ? 'own' : ''}`}>
                    <div class="message-header">
                      <span class="message-author">{msg.fromName || msg.fromAddress}</span>
                      <span class="message-time">{formatDate(msg.receivedAt)}</span>
                    </div>
                    <div class="message-content">{msg.bodyText || msg.preview}</div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
            <div class="message-input">
              <input
                type="text"
                aria-label="Reply message"
                placeholder="Reply…"
                value={newMessage}
                onInput={(e) => (newMessage.value = (e.target as HTMLInputElement).value)}
                onKeyDown={(e) => e.key === 'Enter' && sendReply()}
              />
              <button onClick={sendReply}>Send</button>
            </div>
          </>
        ) : (
          <div class="no-channel-selected">
            <h3>Chat</h3>
            <p>Select an email thread to view the conversation</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default ChatPage;
