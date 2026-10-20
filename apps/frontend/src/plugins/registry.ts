import type { PluginNavItem } from "@shopg41/plugins"
import * as hello from "@shopg41/plugin-hello/client"
import * as agent from "@shopg41/plugin-agent/client"
import type { PluginRoute } from "@shopg41/plugin-hello/client"

export interface PluginNavEntry extends PluginNavItem {
  /** Registry name, matched against the tenant's enabled plugin list. */
  plugin: string
}

/**
 * Frontend plugin composition, build-time. Each plugin's client entry exports
 * nav entries and route components; the host merges them into Layout/main.
 * Nav entries carry their plugin name so the shell can hide disabled plugins.
 */
export const pluginNav: PluginNavEntry[] = [
  ...hello.nav.map((item) => ({ ...item, plugin: "hello" })),
  ...agent.nav.map((item) => ({ ...item, plugin: "agent" })),
]

export const pluginRoutes: PluginRoute[] = [...hello.routes, ...agent.routes]
