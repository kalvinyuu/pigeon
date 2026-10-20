import { route, Router } from "preact-router"
import { useComputed, useSignalEffect } from "@preact/signals"
import { AppShell, useQuery, withBase } from "@shopg41/ui"
import { Button, INPUT } from "./ui"
import { user, authLoading, logout } from "../stores/auth"
import { searchInput, searchQuery } from "../lib/search"
import { pluginNav } from "../plugins/registry"
import { api, type PluginInfo } from "../lib/api"
import { accounts, activeAccount, loadMailbox, setActiveAccount } from "../lib/mailbox"

const TINT = "bg-sky-50"

const CORE_NAV = [
  { href: "/", label: "Home", tint: TINT },
  { href: "/inbox", label: "Inbox", tint: TINT },
  { href: "/sent", label: "Sent", tint: TINT },
  { href: "/drafts", label: "Drafts", tint: TINT },
  { href: "/trash", label: "Trash", tint: TINT },
  { href: "/junk", label: "Junk", tint: TINT },
  { href: "/chat", label: "Chat", tint: TINT },
  { href: "/notes", label: "Notes", tint: TINT },
  { href: "/contacts", label: "Contacts", tint: TINT },
  { href: "/segments", label: "Segments", tint: TINT },
  { href: "/campaigns", label: "Campaigns", tint: TINT },
  { href: "/todos", label: "Todos", tint: TINT },
  { href: "/calendar", label: "Calendar", tint: TINT },
]

const SETTINGS_NAV = { href: "/settings", label: "Settings", tint: TINT }

function Layout({ children }: any) {
  const pluginsQuery = useQuery<PluginInfo[]>(() => ({
    queryKey: ["settings-plugins"],
    staleTime: 0,
    enabled: !!user.value,
    queryFn: () => api.plugins(),
  }))
  const enabledPlugins = useComputed(
    () =>
      new Set(
        (pluginsQuery.data.value ?? [])
          .filter((plugin) => plugin.enabled)
          .map((plugin) => plugin.name),
      ),
  )
  const nav = useComputed(() => [
    ...CORE_NAV,
    ...pluginNav
      .filter((item) => enabledPlugins.value.has(item.plugin))
      .map((item) => ({ href: item.path, label: item.label, tint: TINT })),
    SETTINGS_NAV,
  ])

  useSignalEffect(() => {
    const userId = user.value?.id
    if (!authLoading.value && userId) loadMailbox(true).catch(() => {})
  })

  // Public: render the shell without a session. The API still enforces auth, so
  // a signed-out visitor sees the workspace chrome with demo data.
  const handleLogout = async () => {
    await logout()
    route("/login")
  }

  return (
    <AppShell
      title="Pigeon"
      accent="bg-sky-600"
      nav={nav.value}
      user={{ email: user.value?.email }}
      loading={authLoading.value}
      onSignOut={handleLogout}
      sidebarTop={
        <div>
          <Button class="w-full" onClick={() => route("/compose")}>
            Compose
          </Button>
          {accounts.value.length > 1 && (
            <label class="mt-3 block">
              <span class="sr-only">Mailbox</span>
              <select
                aria-label="Mailbox"
                class={INPUT}
                value={activeAccount.value?.id ?? ""}
                onChange={(e) =>
                  setActiveAccount((e.target as HTMLSelectElement).value).catch(() => {})
                }
              >
                {accounts.value.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.email}
                  </option>
                ))}
              </select>
            </label>
          )}
          <input
            class={`mt-3 ${INPUT}`}
            type="search"
            placeholder="Search mail…"
            aria-label="Search mail"
            value={searchInput.value}
            onInput={(e) => (searchInput.value = (e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                searchQuery.value = searchInput.value
                route("/search")
              }
            }}
          />
        </div>
      }
    >
      {!user.value && (
        <div class="border-b border-sg-border bg-sky-50 px-4 py-2 text-xs text-sg-muted">
          Demo mode — sample data, nothing is saved.{" "}
          <a class="text-sg-primary hover:underline" href={withBase("/login")}>
            Sign in
          </a>{" "}
          to use your own.
        </div>
      )}
      <Router>{children}</Router>
    </AppShell>
  )
}

export default Layout
