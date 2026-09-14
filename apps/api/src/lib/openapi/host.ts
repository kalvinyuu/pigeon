import type { OpenApiHostConfig } from "@shopg41/openapi";
import { componentSchemas } from "./schema";

export const hostConfig: OpenApiHostConfig = {
  title: "Pigeon API",
  version: "2.0.0",
  description: `Multi-tenant CRM and email platform. Tenancy is resolved from the request host (subdomain or verified custom domain) or an \`x-tenant\` header.

**Authentication:** session cookie set by better-auth (email + password). Routes marked with the session scheme require a valid cookie.`,
  servers: [
    { url: "https://pigeon.shopg41.com", description: "Production" },
    { url: "http://localhost:8787", description: "Local (wrangler)" },
    { url: "http://localhost:3003", description: "Local (bun dev-server)" },
  ],
  tags: [
    { name: "System", description: "Health, OpenAPI spec, and API docs" },
    { name: "Auth", description: "Email/password authentication via better-auth" },
    { name: "Emails", description: "Inbox, drafts, sending, attachments, and flags" },
    { name: "Folders", description: "Mail folders per account" },
    { name: "Accounts", description: "Custom domain email accounts" },
    { name: "Chat", description: "Email-thread conversations" },
    { name: "Notes", description: "Notes" },
    { name: "Todos", description: "Tasks with recurrence and priority" },
    { name: "Events", description: "Calendar events" },
    { name: "Contacts", description: "CRM contacts" },
    { name: "Deals", description: "Sales pipelines, stages, and deals" },
    { name: "Search", description: "Full-text search across mail" },
    { name: "Plugins", description: "Operations contributed by plugins" },
  ],
  componentSchemas,
  securitySchemes: {
    cookieAuth: { type: "apiKey", in: "cookie", name: "session" },
  },
};
