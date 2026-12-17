import { useSignal } from "@preact/signals"
import { route } from "preact-router"
import { AppMark, withBase } from "@shopg41/ui"
import { login } from "../stores/auth"
import { AirmailStripe, AppLink, Button, Field, INPUT } from "../components/ui"

function LoginPage() {
  const email = useSignal("")
  const password = useSignal("")
  const error = useSignal("")
  const loading = useSignal(false)

  const handleSubmit = async (e: Event) => {
    e.preventDefault()
    error.value = ""
    loading.value = true
    try {
      await login(email.value, password.value)
      route("/")
    } catch {
      error.value = "That email and password don’t match. Try again."
    } finally {
      loading.value = false
    }
  }

  return (
    <div class="grid min-h-screen place-items-center bg-sg-canvas px-4">
      <div class="w-full max-w-sm rounded-sg-lg border border-sg-border bg-sg-surface p-8 shadow-sg-md">
        <AppMark label="Pigeon" accent="bg-sky-600" size="lg" logoSrc={withBase("/favicon.svg")} />
        <h1 class="font-display mt-6 text-xl font-semibold text-sg-text">Sign in</h1>
        <p class="mt-1 text-sm text-sg-muted">Your mail, on your own domain.</p>
        <AirmailStripe class="mt-5 rounded-full" />
        {error.value && (
          <p role="alert" class="mt-4 text-sm text-sg-danger">
            {error.value}
          </p>
        )}
        <form onSubmit={handleSubmit} class="mt-5 space-y-4">
          <Field label="Email" htmlFor="login-email">
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              spellcheck={false}
              required
              class={INPUT}
              value={email.value}
              onInput={(e) => (email.value = (e.target as HTMLInputElement).value)}
            />
          </Field>
          <Field label="Password" htmlFor="login-password">
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              class={INPUT}
              value={password.value}
              onInput={(e) => (password.value = (e.target as HTMLInputElement).value)}
            />
          </Field>
          <Button type="submit" class="w-full" disabled={loading.value}>
            {loading.value ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <p class="mt-5 text-sm text-sg-muted">
          Don’t have an account?{" "}
          <AppLink href="/register" class="text-sg-primary hover:underline">
            Create one
          </AppLink>
        </p>
      </div>
    </div>
  )
}

export default LoginPage
