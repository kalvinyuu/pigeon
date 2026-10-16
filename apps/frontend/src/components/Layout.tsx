import { route, Router } from "preact-router"
import { AppShell, withBase } from "@shopg41/ui"
import { Button, INPUT } from "./ui"
import { user, authLoading, logout } from "../stores/auth"
import { searchInput, searchQuery } from "../lib/search"
import { pluginNav } from "../plugins/registry"

const TINT = "bg-sky-50"

const NAV = [
  { href: "/", label: "Home", tint: TINT },
  { href: "/inbox", label: "Inbox", tint: TINT },
  { href: "/sent", label: "Sent", tint: TINT },
  { href: "/drafts", label: "Drafts", tint: TINT },
  { href: "/trash", label: "Trash", tint: TINT },
  { href: "/chat", label: "Chat", tint: TINT },
  { href: "/notes", label: "Notes", tint: TINT },
  { href: "/todos", label: "Todos", tint: TINT },
  { href: "/calendar", label: "Calendar", tint: TINT },
  ...pluginNav.map((item) => ({
    href: item.path,
    label: item.label,
    tint: TINT,
  })),
  { href: "/settings", label: "Settings", tint: TINT },
]

function Layout({ children }: any) {
  // Public: render the shell without a session. The API still enforces auth, so
  // a signed-out visitor sees the workspace chrome with empty data.
  const handleLogout = async () => {
    await logout()
    route("/login")
  }

  return (
    <AppShell
      title="Pigeon"
      accent="bg-sky-600"
      nav={NAV}
      user={{ email: user.value?.email }}
      loading={authLoading.value}
      onSignOut={handleLogout}
      sidebarTop={
        <div>
          <Button class="w-full" onClick={() => route("/compose")}>
            Compose
          </Button>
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
