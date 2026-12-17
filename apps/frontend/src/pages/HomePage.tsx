import { useSignalEffect } from "@preact/signals"
import { route } from "preact-router"
import { Container, AppMark, Badge, withBase } from "@shopg41/ui"
import { accounts, loadMailbox, folders } from "../lib/mailbox"
import { AppLink } from "../components/ui"
import { user } from "../stores/auth"

const QUICK = [
  { href: "/compose", label: "Write a message", hint: "Send it now, or save it as a draft" },
  { href: "/inbox", label: "Open the inbox", hint: "Everything that has come in" },
  { href: "/chat", label: "Chat", hint: "Threads, separate from the mailbox" },
  { href: "/calendar", label: "Calendar", hint: "Month, week or day" },
  { href: "/todos", label: "Todos", hint: "What you said you would do" },
  { href: "/notes", label: "Notes", hint: "Scratchpad that syncs" },
]

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

export default function HomePage() {
  useSignalEffect(() => {
    loadMailbox(true).catch(() => {})
  })

  const rows = accounts.value
  const unread = folders.value.reduce((sum, f) => sum + (f.unreadCount || 0), 0)
  const firstName = user.value?.name?.split(" ")[0]

  return (
    <div class="min-h-full bg-sg-canvas">
      {/* Branded header. Pigeon's pitch is owning your mail on your own domain,
          so that is the line, not a feature list. */}
      <section class="border-b border-sg-border bg-sg-surface">
        <Container class="py-12">
          <AppMark
            label="Pigeon"
            accent="bg-sky-600"
            size="lg"
            logoSrc={withBase("/favicon.svg")}
          />
          <h1 class="mt-6 text-3xl font-bold tracking-tight text-sg-text">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}.
          </h1>
          <p class="mt-2 max-w-xl text-lg leading-relaxed text-sg-muted">
            Your mail, on your own domain, on your own server. Nothing leaves the machine but the
            message you are sending.
          </p>
          {unread > 0 && (
            <div class="mt-5">
              <AppLink href="/inbox">
                <Badge tone="brand">{unread} unread — open the inbox</Badge>
              </AppLink>
            </div>
          )}
        </Container>
      </section>

      <Container class="py-10">
        {rows.length === 0 ? (
          <div class="rounded-sg-lg border border-dashed border-sg-border p-10 text-center">
            <h2 class="text-lg font-semibold text-sg-text">No mailbox yet</h2>
            <p class="mx-auto mt-2 max-w-md text-sm text-sg-muted">
              Pigeon needs a domain before it can receive anything. Add one in settings and your
              address is live.
            </p>
            <button
              onClick={() => route("/settings")}
              class="mt-5 rounded-sg-md bg-sg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sg-primary-hover"
            >
              Add a domain
            </button>
          </div>
        ) : (
          <section>
            <h2 class="text-xs font-semibold uppercase tracking-widest text-sg-muted">
              Your mailboxes
            </h2>
            <ul class="mt-3 grid gap-3 sm:grid-cols-2">
              {rows.map((a) => (
                <li
                  key={a.id}
                  class="flex items-center justify-between gap-3 rounded-sg-lg border border-sg-border bg-sg-surface p-4"
                >
                  <div class="min-w-0">
                    <p class="truncate font-medium text-sg-text">{a.email}</p>
                    <p class="mt-0.5 text-xs text-sg-muted">
                      {a.isVerified ? "Verified" : "Waiting on DNS"}
                      {a.isCatchAll ? " · catch-all" : ""}
                    </p>
                  </div>
                  {!a.isVerified && <Badge tone="neutral">unverified</Badge>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section class="mt-10">
          <h2 class="text-xs font-semibold uppercase tracking-widest text-sg-muted">Go to</h2>
          <ul class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK.map((q) => (
              <li key={q.href}>
                <AppLink
                  href={q.href}
                  class="block rounded-sg-lg border border-sg-border bg-sg-surface p-4 transition-colors hover:border-sg-border-strong"
                >
                  <span class="block font-medium text-sg-text">{q.label}</span>
                  <span class="mt-1 block text-sm text-sg-muted">{q.hint}</span>
                </AppLink>
              </li>
            ))}
          </ul>
        </section>
      </Container>
    </div>
  )
}
