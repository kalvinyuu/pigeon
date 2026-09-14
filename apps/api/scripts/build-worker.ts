import { build, type Plugin } from "esbuild";
import { resolve } from "node:path";

const dir = import.meta.dir;
const outfile = resolve(dir, "../dist-cf/worker.js");

const plugins: Plugin[] = [
  {
    name: "cf-shopg41-db",
    setup(b) {
      b.onResolve({ filter: /^@shopg41\/db$/ }, () => ({
        path: resolve(dir, "../src/db-neon.ts"),
      }));
    },
  },
];

await build({
  entryPoints: [resolve(dir, "../worker.ts")],
  outfile,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "esnext",
  plugins,
  external: ["node:fs", "node:fs/promises", "node:path"],
  alias: {
    "@smithy/node-http-handler": resolve(dir, "../src/lib/smithy-node-http-handler-shim.ts"),
  },
  logLevel: "info",
});

console.log("[build-api] wrote", outfile);