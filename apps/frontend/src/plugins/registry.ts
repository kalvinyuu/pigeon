import type { PluginNavItem } from "@shopg41/plugins";
import * as hello from "@shopg41/plugin-hello/client";
import * as agent from "@shopg41/plugin-agent/client";
import type { PluginRoute } from "@shopg41/plugin-hello/client";

/**
 * Frontend plugin composition, build-time. Each plugin's client entry exports
 * nav entries and route components; the host merges them into Layout/main.
 */
export const pluginNav: PluginNavItem[] = [...hello.nav, ...agent.nav];

export const pluginRoutes: PluginRoute[] = [...hello.routes, ...agent.routes];
