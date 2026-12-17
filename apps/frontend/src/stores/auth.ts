import { signal } from "@preact/signals"
import { createAuthClient } from "better-auth/client"
import { runtimeBase } from "@shopg41/ui"
import type { User } from "better-auth"

const devApiUrl = (import.meta as any).env?.DEV ? (import.meta as any).env?.VITE_API_URL : undefined

export const authClient = createAuthClient({
  baseURL: devApiUrl || window.location.origin + runtimeBase().replace(/\/$/, ""),
})

export const user = signal<User | null>(null)
export const authLoading = signal(true)

;(async () => {
  try {
    const { data } = await authClient.getSession()
    user.value = data?.user ?? null
  } catch {}
  authLoading.value = false
})()

export async function refreshSession() {
  const { data } = await authClient.getSession()
  user.value = data?.user ?? null
  authLoading.value = false
  return user.value
}

export async function login(email: string, password: string) {
  const result = await authClient.signIn.email({ email, password })
  if (result.error) throw new Error(result.error.message || "Sign in failed")
  await refreshSession()
}

export async function register(email: string, password: string, name: string) {
  const result = await authClient.signUp.email({ email, password, name })
  if (result.error) throw new Error(result.error.message || "Registration failed")
  await refreshSession()
}

export async function logout() {
  try {
    await authClient.signOut()
  } catch {
    // demo/offline: the session is already gone as far as the UI is concerned
  }
  user.value = null
}
