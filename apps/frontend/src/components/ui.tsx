import type { ComponentChildren, JSX } from "preact"
import { route } from "preact-router"
import { withBase } from "@shopg41/ui"

/**
 * Internal navigation. `withBase` keeps Cmd-click / middle-click / open-in-new-tab
 * correct under the /pigeon/ mount; the click handler keeps plain clicks in the SPA.
 */
export function AppLink({
  href,
  class: className = "",
  onClick,
  children,
  ...rest
}: JSX.IntrinsicElements["a"] & { href: string }) {
  return (
    <a
      {...rest}
      href={withBase(href)}
      class={className}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented) return
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        route(href)
      }}
    >
      {children}
    </a>
  )
}

export function PageHeader({
  title,
  meta,
  actions,
}: {
  title: string
  meta?: ComponentChildren
  actions?: ComponentChildren
}) {
  return (
    <header class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h1 class="font-display text-2xl font-semibold tracking-tight text-sg-text">{title}</h1>
        {meta && <p class="mt-1 text-sm text-sg-muted">{meta}</p>}
      </div>
      {actions && <div class="flex items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Card({
  children,
  class: className = "",
}: {
  children?: ComponentChildren
  class?: string
}) {
  return (
    <section class={`rounded-sg-lg border border-sg-border bg-sg-surface ${className}`}>
      {children}
    </section>
  )
}

const VARIANTS = {
  primary: "bg-sg-primary text-white hover:bg-sg-primary-hover",
  secondary: "border border-sg-border bg-sg-surface text-sg-text hover:bg-sg-surface-muted",
  ghost: "text-sg-muted hover:bg-sg-surface-muted hover:text-sg-text",
  danger: "text-sg-danger hover:bg-sg-surface-muted",
  dangerSolid: "bg-sg-danger text-white hover:brightness-95",
} as const

export function Button({
  variant = "primary",
  class: className = "",
  type = "button",
  ...rest
}: JSX.IntrinsicElements["button"] & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      {...rest}
      type={type}
      class={`inline-flex items-center justify-center gap-1.5 rounded-sg-md border border-transparent px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:[box-shadow:var(--sg-focus-ring)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-wait ${VARIANTS[variant]} ${className}`}
    />
  )
}

export function IconButton({
  label,
  class: className = "",
  type = "button",
  ...rest
}: JSX.IntrinsicElements["button"] & { label: string }) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={label}
      class={`grid h-8 w-8 shrink-0 place-items-center rounded-sg-md border border-transparent text-base leading-none text-sg-muted transition-colors hover:bg-sg-surface-muted hover:text-sg-text ${className}`}
    />
  )
}

export const INPUT =
  "w-full rounded-sg-md border border-sg-border bg-sg-surface px-3 py-2 text-sm text-sg-text placeholder:text-sg-muted focus:border-sg-primary"

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string
  htmlFor: string
  hint?: string
  error?: string
  children?: ComponentChildren
}) {
  return (
    <div>
      <label htmlFor={htmlFor} class="mb-1 block text-sm font-medium text-sg-text">
        {label}
      </label>
      {children}
      {hint && <p class="mt-1 text-xs text-sg-muted">{hint}</p>}
      {error && <p class="mt-1 text-xs text-sg-danger">{error}</p>}
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body?: ComponentChildren
  action?: ComponentChildren
}) {
  return (
    <div class="rounded-sg-lg border border-dashed border-sg-border p-10 text-center">
      <h2 class="text-base font-semibold text-sg-text">{title}</h2>
      {body && <p class="mx-auto mt-2 max-w-md text-sm text-sg-muted">{body}</p>}
      {action && <div class="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <p class="py-12 text-center text-sm text-sg-muted">{label}</p>
}

export function AirmailStripe({ class: className = "" }: { class?: string }) {
  return <div aria-hidden="true" class={`bg-airmail h-1 w-full ${className}`} />
}
