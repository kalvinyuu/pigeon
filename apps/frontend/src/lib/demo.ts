import { authLoading, user } from "../stores/auth"

// Signed-out visitors get a populated mailbox so every screen has something to
// show. The app's `/api` reads are answered locally; `/api/auth/*` always passes
// through so signing in still works. Writes report success but are not stored.

const demo = () => !authLoading.value && !user.value

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
}

const now = Date.now()
const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString()

const ACCOUNT_ID = "demo-account"
const FOLDERS = [
  { id: "f-inbox", accountId: ACCOUNT_ID, name: "Inbox", messageCount: 5, unreadCount: 2 },
  { id: "f-sent", accountId: ACCOUNT_ID, name: "Sent", messageCount: 2, unreadCount: 0 },
  { id: "f-drafts", accountId: ACCOUNT_ID, name: "Drafts", messageCount: 1, unreadCount: 0 },
  { id: "f-trash", accountId: ACCOUNT_ID, name: "Trash", messageCount: 1, unreadCount: 0 },
]

const email = (
  id: string,
  folderId: string,
  fromName: string,
  fromAddress: string,
  subject: string,
  preview: string,
  offsetMs: number,
  extra: Record<string, unknown> = {},
) => ({
  id,
  accountId: ACCOUNT_ID,
  folderId,
  messageId: `<${id}@demo.pigeon>`,
  fromName,
  fromAddress,
  toName: "You",
  toAddress: "you@demo.pigeon",
  cc: "",
  bcc: "",
  replyTo: "",
  subject,
  preview,
  isRead: true,
  isStarred: false,
  isDeleted: false,
  isDraft: false,
  receivedAt: iso(offsetMs),
  size: 2048,
  ...extra,
})

const EMAILS = [
  email(
    "e1",
    "f-inbox",
    "Ada Lovelace",
    "ada@example.com",
    "Welcome to Pigeon",
    "Thanks for signing up — here's how to get the most out of your inbox.",
    -30 * 60_000,
    { isRead: false, isStarred: true },
  ),
  email(
    "e2",
    "f-inbox",
    "GitHub",
    "notifications@github.com",
    "[repo] 3 new pull requests",
    "Two are ready to merge and one needs review.",
    -2 * 3600_000,
    { isRead: false },
  ),
  email(
    "e3",
    "f-inbox",
    "Stripe",
    "receipts@stripe.com",
    "Your invoice is available",
    "Invoice #0042 for £28.00 was paid successfully.",
    -26 * 3600_000,
  ),
  email(
    "e4",
    "f-inbox",
    "Grace Hopper",
    "grace@example.com",
    "Re: compiler notes",
    "The bug was an off-by-one in the loop bound — fixed now.",
    -3 * 86400_000,
  ),
  email(
    "e5",
    "f-inbox",
    "Newsletter",
    "digest@example.com",
    "This week in email",
    "Self-hosting, deliverability, and a neat DKIM trick.",
    -6 * 86400_000,
  ),
  email(
    "e6",
    "f-sent",
    "You",
    "you@demo.pigeon",
    "Re: Welcome to Pigeon",
    "Glad to be here — trying the self-hosted setup now.",
    -25 * 60_000,
  ),
  email(
    "e7",
    "f-sent",
    "You",
    "you@demo.pigeon",
    "Invoice question",
    "Could you resend invoice #0042 to accounts@?",
    -2 * 86400_000,
  ),
  email(
    "e8",
    "f-drafts",
    "You",
    "you@demo.pigeon",
    "Draft: launch plan",
    "Rough notes for the launch…",
    -5 * 3600_000,
    { isDraft: true, isRead: true },
  ),
  email(
    "e9",
    "f-trash",
    "Spam",
    "spam@example.com",
    "You've won!",
    "Click here to claim your prize.",
    -10 * 86400_000,
    { isDeleted: true },
  ),
]

const DETAILS: Record<string, { text: string; html: string; attachments: unknown[] }> = {
  e1: {
    text: "Hi there,\n\nThanks for signing up to Pigeon. This is a demo mailbox — reply to anything, star a message, or try the AI tools. Nothing here is sent or saved.\n\n— The Pigeon team",
    html: "<p>Hi there,</p><p>Thanks for signing up to <strong>Pigeon</strong>. This is a demo mailbox — reply to anything, star a message, or try the AI tools. Nothing here is sent or saved.</p><p>— The Pigeon team</p>",
    attachments: [
      {
        id: "a1",
        emailId: "e1",
        filename: "welcome.pdf",
        contentType: "application/pdf",
        size: 184320,
        cid: "",
      },
    ],
  },
  e2: {
    text: "3 pull requests are waiting:\n  #128 Fix DKIM verification\n  #129 Add calendar view\n  #130 Tidy inbox styles",
    html: "",
    attachments: [],
  },
}

const THREADS = [
  {
    threadId: "t1",
    subject: "Welcome to Pigeon",
    preview: "Glad to be here — trying the self-hosted setup now.",
    fromAddress: "you@demo.pigeon",
    fromName: "You",
    toAddress: "ada@example.com",
    toName: "Ada",
    isRead: true,
    lastReceivedAt: iso(-25 * 60_000),
    lastEmailId: "e6",
    messageCount: 2,
  },
  {
    threadId: "t2",
    subject: "Invoice #0042",
    preview: "Could you resend invoice #0042 to accounts@?",
    fromAddress: "you@demo.pigeon",
    fromName: "You",
    toAddress: "receipts@stripe.com",
    toName: "Stripe",
    isRead: true,
    lastReceivedAt: iso(-2 * 86400_000),
    lastEmailId: "e7",
    messageCount: 2,
  },
]

const THREAD_MESSAGES: Record<string, unknown[]> = {
  t1: [
    {
      id: "e1",
      accountId: ACCOUNT_ID,
      folderId: "f-inbox",
      messageId: "<e1@demo.pigeon>",
      fromName: "Ada Lovelace",
      fromAddress: "ada@example.com",
      toName: "You",
      toAddress: "you@demo.pigeon",
      cc: "",
      subject: "Welcome to Pigeon",
      preview: "Thanks for signing up",
      isRead: true,
      isDeleted: false,
      isDraft: false,
      receivedAt: iso(-30 * 60_000),
      bodyText: "Hi there,\n\nThanks for signing up to Pigeon.",
      bodyHtml: "",
      inReplyTo: null,
      threadId: "t1",
    },
    {
      id: "e6",
      accountId: ACCOUNT_ID,
      folderId: "f-sent",
      messageId: "<e6@demo.pigeon>",
      fromName: "You",
      fromAddress: "you@demo.pigeon",
      toName: "Ada",
      toAddress: "ada@example.com",
      cc: "",
      subject: "Re: Welcome to Pigeon",
      preview: "Glad to be here",
      isRead: true,
      isDeleted: false,
      isDraft: false,
      receivedAt: iso(-25 * 60_000),
      bodyText: "Glad to be here — trying the self-hosted setup now.",
      bodyHtml: "",
      inReplyTo: "<e1@demo.pigeon>",
      threadId: "t1",
    },
  ],
  t2: [
    {
      id: "e3",
      accountId: ACCOUNT_ID,
      folderId: "f-inbox",
      messageId: "<e3@demo.pigeon>",
      fromName: "Stripe",
      fromAddress: "receipts@stripe.com",
      toName: "You",
      toAddress: "you@demo.pigeon",
      cc: "",
      subject: "Your invoice is available",
      preview: "Invoice #0042",
      isRead: true,
      isDeleted: false,
      isDraft: false,
      receivedAt: iso(-26 * 3600_000),
      bodyText: "Invoice #0042 for £28.00 was paid.",
      bodyHtml: "",
      inReplyTo: null,
      threadId: "t2",
    },
    {
      id: "e7",
      accountId: ACCOUNT_ID,
      folderId: "f-sent",
      messageId: "<e7@demo.pigeon>",
      fromName: "You",
      fromAddress: "you@demo.pigeon",
      toName: "Stripe",
      toAddress: "receipts@stripe.com",
      cc: "",
      subject: "Re: Invoice #0042",
      preview: "Could you resend",
      isRead: true,
      isDeleted: false,
      isDraft: false,
      receivedAt: iso(-2 * 86400_000),
      bodyText: "Could you resend invoice #0042 to accounts@?",
      bodyHtml: "",
      inReplyTo: "<e3@demo.pigeon>",
      threadId: "t2",
    },
  ],
}

const today = new Date()
const todayUuid = `${today.getDate()}-${today.toLocaleString("en-US", { month: "long" })}-${today.getFullYear()}`

const EVENTS = [
  {
    id: 1,
    emoji: "📬",
    name: "Welcome to Pigeon",
    desc: "A demo event on today's date. Add, edit, and delete events from the calendar.",
    destination: `gen-${todayUuid}`,
    altDestination: `cc-${todayUuid}`,
  },
  {
    id: 2,
    emoji: "☕",
    name: "Inbox zero coffee",
    desc: "Celebrate the small wins.",
    destination: `gen-${todayUuid}`,
    altDestination: `cc-${todayUuid}`,
  },
]

const TODOS = [
  {
    id: "td1",
    userId: "demo",
    noteId: null,
    title: "Reply to Ada",
    description: "Welcome thread",
    status: "pending",
    priority: "high",
    dueDate: iso(4 * 3600_000).slice(0, 10),
    recurrenceType: "none",
    recurrenceInterval: 1,
    recurrenceDays: null,
    createdAt: iso(-3600_000),
    updatedAt: iso(-3600_000),
  },
  {
    id: "td2",
    userId: "demo",
    noteId: null,
    title: "Review pull requests",
    description: null,
    status: "pending",
    priority: "medium",
    dueDate: null,
    recurrenceType: "none",
    recurrenceInterval: 1,
    recurrenceDays: null,
    createdAt: iso(-2 * 86400_000),
    updatedAt: iso(-2 * 86400_000),
  },
  {
    id: "td3",
    userId: "demo",
    noteId: null,
    title: "Pay invoice #0042",
    description: null,
    status: "done",
    priority: "low",
    dueDate: null,
    recurrenceType: "none",
    recurrenceInterval: 1,
    recurrenceDays: null,
    createdAt: iso(-3 * 86400_000),
    updatedAt: iso(-86400_000),
  },
]

function pathOf(url: string): string {
  const i = url.indexOf("/api/")
  return (i >= 0 ? url.slice(i) : url).split("?")[0]
}

function queryOf(url: string): URLSearchParams {
  const i = url.indexOf("?")
  return new URLSearchParams(i >= 0 ? url.slice(i + 1) : "")
}

function handler(url: string, method: string): unknown | undefined {
  const path = pathOf(url)
  const q = queryOf(url)

  if (path === "/api/accounts" && method === "GET") {
    return {
      accounts: [
        {
          id: ACCOUNT_ID,
          email: "you@demo.pigeon",
          domain: "demo.pigeon",
          isCatchAll: false,
          isVerified: true,
          createdAt: iso(-30 * 86400_000),
        },
      ],
    }
  }
  if (/^\/api\/accounts\/[^/]+\/verify$/.test(path)) return { ok: true }

  if (path === "/api/folders" && method === "GET") return { folders: FOLDERS }

  if (path === "/api/emails" && method === "GET") {
    const folderId = q.get("folderId")
    const list = folderId ? EMAILS.filter((e) => e.folderId === folderId) : EMAILS
    return { emails: list, offset: Number(q.get("offset") ?? 0) }
  }
  if (/^\/api\/emails\/[^/]+$/.test(path) && method === "GET") {
    const id = path.split("/").pop() as string
    const found = EMAILS.find((e) => e.id === id) ?? EMAILS[0]
    const d = DETAILS[found.id] ?? { text: found.preview, html: "", attachments: [] }
    return { email: found, ...d }
  }
  if (path === "/api/search" && method === "GET") {
    const term = (q.get("q") ?? "").toLowerCase()
    const hits = term
      ? EMAILS.filter((e) => `${e.subject} ${e.fromName} ${e.preview}`.toLowerCase().includes(term))
      : EMAILS
    return { emails: hits }
  }

  if (path === "/api/chat/threads" && method === "GET") return { threads: THREADS }
  if (/^\/api\/chat\/threads\/[^/]+$/.test(path) && method === "GET") {
    const id = path.split("/").pop() as string
    return { messages: THREAD_MESSAGES[id] ?? [] }
  }

  if (path === "/api/notes" && method === "GET") {
    return {
      notes: [
        email(
          "n1",
          "f-inbox",
          "You",
          "you@demo.pigeon",
          "Launch plan",
          "Rough notes for the launch…",
          -5 * 3600_000,
        ),
      ],
    }
  }

  if (path === "/api/events" && method === "GET") return EVENTS

  if (path === "/api/todos" && method === "GET") {
    const status = q.get("status")
    return { todos: status ? TODOS.filter((t) => t.status === status) : TODOS }
  }

  if (path === "/api/admin/plugins" && method === "GET") return { plugins: [] }

  // Writes: acknowledge so the UI's optimistic flows keep working.
  if (path.startsWith("/api/")) return { ok: true }
  return undefined
}

/** Answer the app's `/api` reads with demo data while there is no session. */
export function installDemoFetch(): void {
  if (typeof window === "undefined") return
  const original = window.fetch.bind(window)
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase()
      if (demo() && url.includes("/api/") && !url.includes("/api/auth/")) {
        const result = handler(url, method)
        if (result !== undefined) return Promise.resolve(json(result))
      }
    } catch {
      // fall through to the real fetch
    }
    return original(input as RequestInfo | URL, init)
  }) as typeof fetch
}
