import type { Context } from "hono";
import { eq, isNull, type SQL } from "drizzle-orm";
import { auth } from "../auth/index.js";
import { getTenant, requireTenant } from "@shopg41/auth";

export async function getUserId(c: Context): Promise<string | null> {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export function getTenantId(c: Context): number | null {
  return getTenant(c)?.id ?? null;
}

export function tenantFilter(column: any, tenantId: number | null): SQL {
  return tenantId == null ? isNull(column) : eq(column, tenantId);
}
