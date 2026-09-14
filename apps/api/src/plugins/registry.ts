import type { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { registerRoute } from "@shopg41/openapi";
import { schema } from "@shopg41/db";
import { getTenant } from "@shopg41/auth";
import {
  createPluginRegistry,
  mountPlugins,
  pluginGate,
  type PluginHostApi,
  type Shopg41Plugin,
} from "@shopg41/plugins";
import { helloPlugin } from "@shopg41/plugin-hello";
import { agentPlugin } from "@shopg41/plugin-agent";
import { db } from "../auth/index.js";
import { getTenantId, getUserId } from "../lib/auth.js";
import { hookBus } from "./hooks.js";
import "./notifications.js";

/**
 * Pigeon's plugin registry. Build-time composition: every plugin is imported
 * here and bundled. Cloudflare Workers cannot load modules at runtime, so this
 * list is the single source of truth for what ships.
 */
export const plugins: Shopg41Plugin[] = createPluginRegistry([helloPlugin, agentPlugin]);

const TTL_MS = 30_000;
const cache = new Map<string, { enabled: boolean; config: Record<string, unknown>; at: number }>();

async function load(tenantId: number, name: string) {
  const key = `${tenantId}:${name}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;

  const rows = await db
    .select()
    .from(schema.tenantPlugins)
    .where(
      and(
        eq(schema.tenantPlugins.tenantId, tenantId),
        eq(schema.tenantPlugins.pluginName, name),
      ),
    )
    .limit(1);

  const record = {
    enabled: rows[0]?.enabled ?? false,
    config: (rows[0]?.config ?? {}) as Record<string, unknown>,
    at: Date.now(),
  };
  cache.set(key, record);
  return record;
}

export const pluginHostApi: PluginHostApi = {
  async isEnabled(tenantId, name) {
    return (await load(tenantId, name)).enabled;
  },
  async getConfig(tenantId, name) {
    return (await load(tenantId, name)).config;
  },
};

export function invalidatePluginCache(): void {
  cache.clear();
}

export async function registerPlugins(app: Hono<any>) {
  return mountPlugins(app, plugins, {
    env: process.env,
    registerRoute,
    plugins: pluginHostApi,
    hooks: hookBus,
    gate: (name) => pluginGate(name, (c) => getTenant(c)?.id ?? null, pluginHostApi),
    db,
    getTenantId,
    getUserId,
    log: (message) => console.log(`[pigeon/plugins] ${message}`),
  });
}
