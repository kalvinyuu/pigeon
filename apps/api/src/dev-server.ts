import { serve } from "@hono/node-server";
import app from "./index.js";

const port = parseInt(process.env.PORT || "3003");
serve({ fetch: app.fetch, port });
console.log(`Pigeon API running on http://localhost:${port}`);
