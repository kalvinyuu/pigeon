// Alias target for `@smithy/node-http-handler` in the Cloudflare Workers build.
// The node handler needs node:http/https sockets, which workerd lacks. Swap the
// AWS SDK onto the fetch-based handler under the same class name.
import { FetchHttpHandler, streamCollector } from "@smithy/fetch-http-handler";

export { streamCollector };
export const NodeHttpHandler = FetchHttpHandler;