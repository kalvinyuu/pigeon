import { withBase } from "@shopg41/ui"

export interface EmailAccount {
  id: string
  email: string
  domain: string
  isCatchAll: boolean
  isVerified: boolean
  createdAt: string
}

export interface Folder {
  id: string
  accountId: string
  name: string
  messageCount: number
  unreadCount: number
}

export interface Email {
  id: string
  accountId: string
  folderId: string
  messageId: string
  fromName: string
  fromAddress: string
  toName: string
  toAddress: string
  cc: string
  bcc: string
  replyTo: string
  subject: string
  preview: string
  isRead: boolean
  isStarred: boolean
  isDeleted: boolean
  isDraft: boolean
  receivedAt: string
  size: number
}

export interface Attachment {
  id: string
  emailId: string
  filename: string
  contentType: string
  size: number
  cid: string
}

export interface EmailDetail {
  email: Email
  text: string
  html: string
  attachments: Attachment[]
}

export interface Thread {
  threadId: string
  subject: string
  preview: string
  fromAddress: string
  fromName: string
  toAddress: string
  toName: string
  isRead: boolean
  lastReceivedAt: string
  lastEmailId: string
  messageCount: number
}

export interface ThreadMessage {
  id: string
  accountId: string
  folderId: string
  messageId: string
  fromName: string
  fromAddress: string
  toName: string
  toAddress: string
  cc: string
  subject: string
  preview: string
  isRead: boolean
  isDeleted: boolean
  isDraft: boolean
  receivedAt: string
  bodyText: string
  bodyHtml: string
  inReplyTo: string | null
  threadId: string
}

export interface Todo {
  id: string
  userId: string
  noteId: string | null
  title: string
  description: string | null
  status: "pending" | "done"
  priority: "low" | "medium" | "high"
  dueDate: string | null
  recurrenceType: "none" | "hourly" | "daily" | "weekly" | "monthly" | "custom"
  recurrenceInterval: number
  recurrenceDays: string | null
  createdAt: string
  updatedAt: string
}

export interface PluginConfigField {
  key: string
  label: string
  type: "string" | "number" | "boolean" | "select"
  description?: string
  required?: boolean
  default?: unknown
  options?: { label: string; value: string }[]
}

export interface PluginInfo {
  name: string
  version: string
  nav: { label: string; path: string; icon?: string }[]
  config: PluginConfigField[]
  enabled: boolean
  values: Record<string, unknown>
}

async function handle(res: Response): Promise<any> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || `Request failed (${res.status})`)
  }
  return res.json()
}

export const api = {
  async accounts(): Promise<EmailAccount[]> {
    return (await handle(await fetch("/api/accounts"))).accounts || []
  },

  async verifyAccount(id: string): Promise<void> {
    await handle(await fetch(`/api/accounts/${id}/verify`, { method: "POST" }))
  },

  async folders(accountId: string): Promise<Folder[]> {
    return (
      (await handle(await fetch(`/api/folders?accountId=${encodeURIComponent(accountId)}`)))
        .folders || []
    )
  },

  async emails(
    folderId?: string,
    offset = 0,
    limit = 50,
  ): Promise<{ emails: Email[]; offset: number }> {
    const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) })
    if (folderId) qs.set("folderId", folderId)
    return handle(await fetch(`/api/emails?${qs}`))
  },

  async email(id: string): Promise<EmailDetail> {
    return handle(await fetch(`/api/emails/${id}`))
  },

  async search(q: string): Promise<{ emails: Email[] }> {
    return handle(await fetch(`/api/search?q=${encodeURIComponent(q)}`))
  },

  patchEmail(id: string, patch: Record<string, unknown>) {
    return fetch(`/api/emails/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
  },

  deleteEmail(id: string) {
    return fetch(`/api/emails/${id}`, { method: "DELETE" })
  },

  send(payload: {
    from: string
    to: string | string[]
    cc?: string | string[]
    bcc?: string | string[]
    subject: string
    text?: string
    html?: string
    replyTo?: string
  }) {
    return fetch("/api/emails/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  },

  createDraft(payload: {
    from: string
    to?: string
    cc?: string
    bcc?: string
    subject?: string
    text?: string
    html?: string
  }) {
    return fetch("/api/emails/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(handle)
  },

  updateDraft(
    id: string,
    payload: {
      from: string
      to?: string
      cc?: string
      bcc?: string
      subject?: string
      text?: string
      html?: string
    },
  ) {
    return fetch(`/api/emails/drafts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(handle)
  },

  attachmentUrl(emailId: string, attachmentId: string) {
    return withBase(`/api/emails/${emailId}/attachments/${attachmentId}`)
  },

  // Chat (email threads)
  async threads(): Promise<Thread[]> {
    return (await handle(await fetch("/api/chat/threads"))).threads || []
  },

  async threadMessages(threadId: string): Promise<ThreadMessage[]> {
    return (
      (await handle(await fetch(`/api/chat/threads/${encodeURIComponent(threadId)}`))).messages ||
      []
    )
  },

  async reply(payload: {
    from: string
    to: string | string[]
    subject: string
    text?: string
    html?: string
    threadId: string
    inReplyTo?: string
  }) {
    return handle(
      await fetch("/api/chat/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    )
  },

  // Notes
  async notes(): Promise<Email[]> {
    return (await handle(await fetch("/api/notes"))).notes || []
  },

  async createNote(payload: { from: string; title: string; text?: string; html?: string }) {
    return handle(
      await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    )
  },

  // Todos
  async todos(
    due?: "overdue" | "today" | "this_week" | "later",
    status?: "pending" | "done",
  ): Promise<Todo[]> {
    const qs = new URLSearchParams()
    if (due) qs.set("due", due)
    if (status) qs.set("status", status)
    return (await handle(await fetch(`/api/todos?${qs}`))).todos || []
  },

  async createTodo(payload: {
    title: string
    description?: string
    priority?: string
    dueDate?: string
    recurrenceType?: string
    recurrenceInterval?: number
    recurrenceDays?: string
  }) {
    return handle(
      await fetch("/api/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    )
  },

  async patchTodo(id: string, patch: Record<string, unknown>) {
    return handle(
      await fetch(`/api/todos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
    )
  },

  async deleteTodo(id: string) {
    return fetch(`/api/todos/${id}`, { method: "DELETE" })
  },

  // Plugins (admin)
  async plugins(): Promise<PluginInfo[]> {
    return (await handle(await fetch("/api/admin/plugins"))).plugins || []
  },

  async updatePlugin(name: string, patch: { enabled?: boolean; config?: Record<string, unknown> }) {
    return handle(
      await fetch(`/api/admin/plugins/${name}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
    )
  },
}
