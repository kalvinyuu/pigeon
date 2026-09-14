// Self-check for the Workers/Neon withTenant path in src/db-neon.ts.
// Run: bun scripts/check-tenant.ts
//
// Covers the branch RLS depends on: nesting short-circuits, the no-tenant-URL
// fallback runs `fn` without opening a WebSocket Pool, and results/errors
// propagate. The WebSocket transaction branch needs a live tenant DB and is
// exercised by the operator RLS rollout, not here.

import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/pigeon";
process.env.TENANT_DATABASE_URL = "";

const { withTenant } = await import("../src/db-neon");

let calls = 0;
const nested = await withTenant(1, async () => {
  calls++;
  return withTenant(2, async () => {
    calls++;
    return "inner";
  });
});
assert.equal(nested, "inner");
assert.equal(calls, 2, "nested withTenant must run fn exactly once");

assert.equal(await withTenant(1, () => 42), 42, "sync fn result propagates");

await assert.rejects(
  async () => withTenant(1, () => Promise.reject(new Error("boom"))),
  /boom/,
  "errors propagate",
);

console.log("ok: withTenant fallback + nesting + propagation");
