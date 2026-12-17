import { useSignal } from "@preact/signals"
import { route } from "preact-router"
import { AppMark, withBase } from "@shopg41/ui"
import { register } from "../stores/auth"
import { AirmailStripe, AppLink, Button, Field, INPUT } from "../components/ui"

function RegisterPage() {
  const email = useSignal("")
  const password = useSignal("")
  const name = useSignal("")
  const error = useSignal("")
  const loading = useSignal(false)

  const handleSubmit = async (e: Event) => {
    e.preventDefault()
    error.value = ""
    loading.value = true
    try {
      await register(email.value, password.value, name.value)
      route("/")
    } catch {
      error.value = "Registration failed. Check the details and try again."
    } finally {
      loading.value = false
    }
  }

  return (
    <div class="grid min-h-screen place-items-center bg-sg-canvas px-4">
      <div class="w-full max-w-sm rounded-sg-lg border border-sg-border bg-sg-surface p-8 shadow-sg-md">
        <AppMark label="Pigeon" accent="bg-sky-600" size="lg" logoSrc={withBase("/favicon.svg")} />
        <h1 class="font-display mt-6 text-xl font-semibold text-sg-text">Create your account</h1>
        <p class="mt-1 text-sm text-sg-muted">Mail, chat, notes and todos in one place.</p>
        <AirmailStripe class="mt-5 rounded-full" />
        {error.value && (
          <p role="alert" class="mt-4 text-sm text-sg-danger">
            {error.value}
          </p>
        )}
        <form onSubmit={handleSubmit} class="mt-5 space-y-4">
          <Field label="Name" htmlFor="register-name">
            <input
              id="register-name"
              name="name"
              type="text"
              autoComplete="name"
              required
              class={INPUT}
              value={name.value}
              onInput={(e) => (name.value = (e.target as HTMLInputElement).value)}
            />
          </Field>
          <Field label="Email" htmlFor="register-email">
            <input
              id="register-email"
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
          <Field label="Password" htmlFor="register-password" hint="At least 8 characters.">
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              class={INPUT}
              value={password.value}
              onInput={(e) => (password.value = (e.target as HTMLInputElement).value)}
            />
          </Field>
          <Button type="submit" class="w-full" disabled={loading.value}>
            {loading.value ? "Creating account…" : "Create account"}
          </Button>
        </form>
        <p class="mt-5 text-sm text-sg-muted">
          Already have an account?{" "}
          <AppLink href="/login" class="text-sg-primary hover:underline">
            Sign in
          </AppLink>
        </p>
      </div>
    </div>
  )
}

export default RegisterPage
