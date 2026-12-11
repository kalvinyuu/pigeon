import { withBase } from "@shopg41/ui"

export interface EmailAccount {
  id: string
  email: string
  domain: string
  isCatchAll: boolean
  isVerified: boolean
  createdAt: string
  jmapUrl?: string | null
  jmapUsername?: string | null
  jmapSyncedAt?: string | null
  jmapConnected?: boolean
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
  createdAt?: string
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

export interface AddressBookContact {
  id: string
  accountId: string
  name: string | null
  emails: { address: string; label?: string | null }[]
  phones: { number: string; label?: string | null }[]
  organization: string | null
  notes: string | null
}

export interface Lead {
  id: string
  personId: string
  email: string | null
  name: string | null
  jobTitle: string | null
  companyName: string | null
  companyDomain: string | null
  linkedinUrl: string | null
  country: string | null
  phone: string | null
  whyHot: string | null
  campaignId: number | null
  source: string
  becameHotAt: string | null
  repliedAt: string | null
}

export interface Contact {
  id: number
  tenantId: number
  email: string
  name: string | null
  source: string
  tags: string[]
  consentStatus: "unknown" | "pending" | "subscribed" | "unsubscribed" | "bounced" | "complained"
  consentSource: string | null
  consentedAt: string | null
  unsubscribedAt: string | null
  bouncedAt: string | null
  complainedAt: string | null
  lastActivity: string | null
  createdAt: string
  updatedAt: string
}

export interface SegmentRule {
  field: string
  op: string
  value: string | number | string[]
}

export interface Segment {
  id: number
  tenantId: number
  name: string
  rules: SegmentRule[]
  createdAt: string
  updatedAt: string
}

export interface Campaign {
  id: number
  tenantId: number
  segmentId: number | null
  name: string
  status: "draft" | "scheduled" | "sending" | "sent" | "paused" | "ended"
  subject: string | null
  preheader: string | null
  fromAddress: string | null
  replyTo: string | null
  htmlBody: string | null
  textBody: string | null
  scheduledAt: string | null
  sentAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CampaignCounts {
  total: number
  pending: number
  sent: number
  failed: number
  opened: number
  clicked: number
  bounced: number
  complained: number
  unsubscribed: number
}

export interface Suppression {
  id: number
  tenantId: number
  email: string
  reason: string
  source: string | null
  createdAt: string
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

  async createAccount(payload: {
    email: string
    domain: string
    isCatchAll?: boolean
  }): Promise<{ id: string }> {
    return handle(
      await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    )
  },

  async deleteAccount(id: string): Promise<void> {
    await handle(await fetch(`/api/accounts/${id}`, { method: "DELETE" }))
  },

  async connectJmap(
    id: string,
    payload: { url?: string; username?: string; password: string },
  ): Promise<void> {
    await handle(
      await fetch(`/api/accounts/${id}/jmap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    )
  },

  async disconnectJmap(id: string): Promise<void> {
    await handle(await fetch(`/api/accounts/${id}/jmap`, { method: "DELETE" }))
  },

  async syncJmap(id: string): Promise<{ touched: boolean }> {
    return handle(await fetch(`/api/accounts/${id}/jmap/sync`, { method: "POST" }))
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
    attachments?: string[]
    draftId?: string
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
    attachments?: string[]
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
      attachments?: string[]
    },
  ) {
    return fetch(`/api/emails/drafts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(handle)
  },

  async uploadAttachment(file: File): Promise<Attachment> {
    const form = new FormData()
    form.append("file", file)
    return (
      await handle(
        await fetch("/api/emails/attachments", {
          method: "POST",
          body: form,
        }),
      )
    ).attachment
  },

  async deleteAttachment(id: string): Promise<void> {
    await handle(
      await fetch(`/api/emails/attachments/${id}`, {
        method: "DELETE",
      }),
    )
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

  // Contacts
  async contacts(q?: string): Promise<Contact[]> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : ""
    return (await handle(await fetch(`/api/contacts${qs}`))).contacts || []
  },

  async addressBook(q?: string): Promise<AddressBookContact[]> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : ""
    return (await handle(await fetch(`/api/address-book${qs}`))).contacts || []
  },

  async leads(q?: string): Promise<Lead[]> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : ""
    return (await handle(await fetch(`/api/leads${qs}`))).leads || []
  },

  async syncLeads(): Promise<{ added: number; updated: number; total: number }> {
    return handle(await fetch("/api/leads/sync", { method: "POST" }))
  },

  async createContact(payload: {
    email: string
    name?: string
    consentStatus?: string
    consentSource?: string
    tags?: string[]
  }): Promise<Contact> {
    return (
      await handle(
        await fetch("/api/contacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      )
    ).contact
  },

  async updateContact(id: number, patch: Record<string, unknown>): Promise<Contact> {
    return (
      await handle(
        await fetch(`/api/contacts/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        }),
      )
    ).contact
  },

  async contactEmails(email: string): Promise<any[]> {
    return (await handle(await fetch(`/api/contacts/${email}/emails`))).emails || []
  },

  // Segments
  async segments(): Promise<Segment[]> {
    return (await handle(await fetch("/api/segments"))).segments || []
  },

  async createSegment(payload: { name: string; rules?: SegmentRule[] }): Promise<Segment> {
    return (
      await handle(
        await fetch("/api/segments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      )
    ).segment
  },

  async updateSegment(id: number, patch: Record<string, unknown>): Promise<Segment> {
    return (
      await handle(
        await fetch(`/api/segments/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        }),
      )
    ).segment
  },

  async deleteSegment(id: number): Promise<void> {
    await handle(await fetch(`/api/segments/${id}`, { method: "DELETE" }))
  },

  async previewSegment(id: number): Promise<{ count: number; sample: Contact[] }> {
    return handle(await fetch(`/api/segments/${id}/preview`, { method: "POST" }))
  },

  // Campaigns
  async campaigns(): Promise<Campaign[]> {
    return (await handle(await fetch("/api/campaigns"))).campaigns || []
  },

  async campaign(
    id: number,
  ): Promise<{ campaign: Campaign; counts: CampaignCounts; recipients: any[] }> {
    return handle(await fetch(`/api/campaigns/${id}`))
  },

  async createCampaign(payload: Partial<Campaign>): Promise<Campaign> {
    return (
      await handle(
        await fetch("/api/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      )
    ).campaign
  },

  async updateCampaign(id: number, patch: Record<string, unknown>): Promise<Campaign> {
    return (
      await handle(
        await fetch(`/api/campaigns/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        }),
      )
    ).campaign
  },

  async deleteCampaign(id: number): Promise<void> {
    await handle(await fetch(`/api/campaigns/${id}`, { method: "DELETE" }))
  },

  async previewCampaign(id: number): Promise<{ count: number; sample: Contact[] }> {
    return handle(await fetch(`/api/campaigns/${id}/preview`, { method: "POST" }))
  },

  async launchCampaign(id: number): Promise<{ status: string; recipientCount: number }> {
    return handle(await fetch(`/api/campaigns/${id}/launch`, { method: "POST" }))
  },

  async resumeCampaign(id: number): Promise<{ status: string }> {
    return handle(await fetch(`/api/campaigns/${id}/resume`, { method: "POST" }))
  },

  async testSendCampaign(id: number, to: string): Promise<{ success: boolean; messageId: string }> {
    return handle(
      await fetch(`/api/campaigns/${id}/test-send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to }),
      }),
    )
  },

  // Suppressions
  async suppressions(): Promise<Suppression[]> {
    return (await handle(await fetch("/api/suppressions"))).suppressions || []
  },

  async createSuppression(payload: {
    email: string
    reason?: string
    source?: string
  }): Promise<{ id: number }> {
    return handle(
      await fetch("/api/suppressions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    )
  },

  async deleteSuppression(id: number): Promise<void> {
    await handle(await fetch(`/api/suppressions/${id}`, { method: "DELETE" }))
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
