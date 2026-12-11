import {
  registerRoute,
  idSchema,
  queryParam,
  jsonResponse,
  ref,
  arrayOf,
  ErrorSchema,
} from "@shopg41/openapi"
import { cookieAuth } from "./schema"

const emailArray = arrayOf(ref("Email"))
const folderArray = arrayOf(ref("Folder"))
const accountArray = arrayOf(ref("EmailAccount"))
const todoArray = arrayOf(ref("Todo"))
const threadArray = arrayOf(ref("Thread"))
const messageArray = arrayOf(ref("ThreadMessage"))
const contactArray = arrayOf(ref("Contact"))
const eventArray = arrayOf(ref("CalendarEvent"))

const unauthorized = jsonResponse("Unauthorized", ref("Error"))
const notFound = jsonResponse("Not found", ref("Error"))
const badRequest = jsonResponse("Invalid request", ref("Error"))

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/health",
  summary: "Health check",
  tags: ["System"],
  responses: { 200: { description: "Service is healthy" } },
})

registerRoute({
  method: "GET",
  path: "/api/openapi.json",
  summary: "OpenAPI 3.1 specification",
  description: "Full machine-readable API contract, auto-generated from the route registry.",
  tags: ["System"],
  responses: { 200: { description: "OpenAPI spec JSON" } },
})

registerRoute({
  method: "GET",
  path: "/api/docs",
  summary: "API reference documentation (Scalar)",
  tags: ["System"],
  responses: { 200: { description: "HTML documentation" } },
})

// ---------------------------------------------------------------------------
// Auth (better-auth)
// ---------------------------------------------------------------------------
registerRoute({
  method: "POST",
  path: "/api/auth/sign-up/email",
  summary: "Register with email and password",
  tags: ["Auth"],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["email", "password", "name"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", format: "password" },
            name: { type: "string" },
          },
        },
      },
    },
  },
  responses: { 200: { description: "Session created" }, 400: badRequest },
})

registerRoute({
  method: "POST",
  path: "/api/auth/sign-in/email",
  summary: "Sign in with email and password",
  tags: ["Auth"],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", format: "password" },
          },
        },
      },
    },
  },
  responses: { 200: { description: "Session created" }, 401: unauthorized },
})

registerRoute({
  method: "POST",
  path: "/api/auth/sign-out",
  summary: "Sign out the current session",
  tags: ["Auth"],
  security: cookieAuth,
  responses: { 200: { description: "Signed out" } },
})

registerRoute({
  method: "GET",
  path: "/api/auth/get-session",
  summary: "Get the current session",
  tags: ["Auth"],
  security: cookieAuth,
  responses: { 200: { description: "Current session or null" } },
})

// ---------------------------------------------------------------------------
// Email accounts
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/accounts",
  summary: "List email accounts for the current tenant",
  tags: ["Accounts"],
  security: cookieAuth,
  responses: {
    200: jsonResponse("Email accounts", {
      type: "object",
      properties: { accounts: accountArray },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/accounts",
  summary: "Add a custom domain email account",
  tags: ["Accounts"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["email", "domain"],
          properties: {
            email: { type: "string", format: "email" },
            domain: { type: "string" },
          },
        },
      },
    },
  },
  responses: {
    201: jsonResponse("Account created", {
      type: "object",
      properties: { success: { type: "boolean" }, account: ref("EmailAccount") },
    }),
    400: badRequest,
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/accounts/:id/verify",
  summary: "Approve an email account",
  description:
    "Marks the account as verified. Advisory only: the inbound worker accepts mail for any matching account row regardless of this flag.",
  tags: ["Accounts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: {
    200: jsonResponse("Approved", {
      type: "object",
      properties: {
        success: { type: "boolean" },
        isVerified: { type: "boolean" },
      },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "DELETE",
  path: "/api/accounts/:id",
  summary: "Remove an email account",
  tags: ["Accounts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: {
    200: jsonResponse("Deleted", {
      type: "object",
      properties: { success: { type: "boolean" } },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "POST",
  path: "/api/accounts/:id/jmap",
  summary: "Connect an account to a JMAP mail server",
  description:
    "Stores an encrypted app password and registers the mailbox for the minute sync. Pass an empty body to reconnect with the saved credentials.",
  tags: ["Accounts"],
  security: cookieAuth,
  parameters: [idSchema()],
  requestBody: {
    required: false,
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            url: { type: "string", format: "uri" },
            username: { type: "string" },
            password: { type: "string" },
          },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Connected", {
      type: "object",
      properties: {
        success: { type: "boolean" },
        jmapAccountId: { type: "string", nullable: true },
      },
    }),
    400: badRequest,
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "DELETE",
  path: "/api/accounts/:id/jmap",
  summary: "Disconnect an account from its mail server",
  tags: ["Accounts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: {
    200: jsonResponse("Disconnected", {
      type: "object",
      properties: { success: { type: "boolean" } },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "POST",
  path: "/api/accounts/:id/jmap/test",
  summary: "Test the saved mail server connection",
  tags: ["Accounts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Session capabilities" }, 400: badRequest, 401: unauthorized },
})

registerRoute({
  method: "POST",
  path: "/api/accounts/:id/jmap/sync",
  summary: "Run a sync now",
  tags: ["Accounts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Sync result" }, 401: unauthorized, 404: notFound },
})

// ---------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/folders",
  summary: "List folders for an account",
  tags: ["Folders"],
  security: cookieAuth,
  parameters: [queryParam("accountId", { type: "string" }, "Email account id")],
  responses: {
    200: jsonResponse("Folders", {
      type: "object",
      properties: { folders: folderArray },
    }),
    400: badRequest,
    401: unauthorized,
    404: notFound,
  },
})

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/emails",
  summary: "List emails, optionally filtered by folder",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [
    queryParam("folderId", { type: "string" }),
    queryParam("limit", { type: "integer", default: 50 }),
    queryParam("offset", { type: "integer", default: 0 }),
  ],
  responses: {
    200: jsonResponse("Emails", {
      type: "object",
      properties: { emails: emailArray, offset: { type: "integer" } },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "GET",
  path: "/api/emails/:id",
  summary: "Get an email with body and attachments",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: {
    200: jsonResponse("Email detail", {
      type: "object",
      properties: {
        email: ref("Email"),
        text: { type: "string" },
        html: { type: "string" },
        attachments: arrayOf(ref("Attachment")),
      },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "GET",
  path: "/api/emails/:id/attachments/:attachmentId",
  summary: "Download an attachment",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [idSchema("id"), idSchema("attachmentId")],
  responses: { 200: { description: "Attachment bytes" }, 404: notFound },
})

registerRoute({
  method: "POST",
  path: "/api/emails/attachments",
  summary: "Upload an attachment",
  tags: ["Emails"],
  security: cookieAuth,
  responses: { 201: jsonResponse("Attachment created", ref("Attachment")), 401: unauthorized },
})

registerRoute({
  method: "DELETE",
  path: "/api/emails/attachments/:id",
  summary: "Delete an attachment",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Deleted" }, 401: unauthorized, 404: notFound },
})

registerRoute({
  method: "POST",
  path: "/api/emails/drafts",
  summary: "Create a draft",
  tags: ["Emails"],
  security: cookieAuth,
  requestBody: {
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            from: { type: "string" },
            to: { type: "string" },
            cc: { type: "string" },
            bcc: { type: "string" },
            subject: { type: "string" },
            text: { type: "string" },
            html: { type: "string" },
          },
        },
      },
    },
  },
  responses: { 201: jsonResponse("Draft created", ref("Email")), 401: unauthorized },
})

registerRoute({
  method: "PUT",
  path: "/api/emails/drafts/:id",
  summary: "Update a draft",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: jsonResponse("Draft updated", ref("Email")), 401: unauthorized, 404: notFound },
})

registerRoute({
  method: "POST",
  path: "/api/emails/send",
  summary: "Send an email via SES",
  tags: ["Emails"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["from", "to", "subject"],
          properties: {
            from: { type: "string", format: "email" },
            to: { type: "string" },
            cc: { type: "string" },
            bcc: { type: "string" },
            subject: { type: "string" },
            text: { type: "string" },
            html: { type: "string" },
            replyTo: { type: "string" },
          },
        },
      },
    },
  },
  responses: { 200: { description: "Email sent" }, 400: badRequest, 401: unauthorized },
})

registerRoute({
  method: "PATCH",
  path: "/api/emails/:id",
  summary: "Update email flags (e.g. read)",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [idSchema()],
  requestBody: {
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: { isRead: { type: "boolean" }, isStarred: { type: "boolean" } },
        },
      },
    },
  },
  responses: { 200: { description: "Updated" }, 401: unauthorized, 404: notFound },
})

registerRoute({
  method: "DELETE",
  path: "/api/emails/:id",
  summary: "Delete an email",
  tags: ["Emails"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Deleted" }, 401: unauthorized, 404: notFound },
})

// ---------------------------------------------------------------------------
// Chat (email threads)
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/chat/threads",
  summary: "List email threads",
  tags: ["Chat"],
  security: cookieAuth,
  responses: {
    200: jsonResponse("Threads", {
      type: "object",
      properties: { threads: threadArray },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "GET",
  path: "/api/chat/threads/:id",
  summary: "List messages in a thread",
  tags: ["Chat"],
  security: cookieAuth,
  parameters: [idSchema("id")],
  responses: {
    200: jsonResponse("Messages", {
      type: "object",
      properties: { messages: messageArray },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/chat/reply",
  summary: "Reply to a thread",
  tags: ["Chat"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["from", "to", "subject", "threadId"],
          properties: {
            from: { type: "string" },
            to: { type: "string" },
            subject: { type: "string" },
            text: { type: "string" },
            html: { type: "string" },
            threadId: { type: "string" },
            inReplyTo: { type: "string" },
          },
        },
      },
    },
  },
  responses: { 200: { description: "Reply sent" }, 401: unauthorized },
})

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/notes",
  summary: "List notes",
  tags: ["Notes"],
  security: cookieAuth,
  responses: {
    200: jsonResponse("Notes", {
      type: "object",
      properties: { notes: emailArray },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/notes",
  summary: "Create a note",
  tags: ["Notes"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["title"],
          properties: {
            from: { type: "string" },
            title: { type: "string" },
            text: { type: "string" },
            html: { type: "string" },
          },
        },
      },
    },
  },
  responses: {
    201: jsonResponse("Note created", ref("Email")),
    400: badRequest,
    401: unauthorized,
  },
})

// ---------------------------------------------------------------------------
// Todos
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/todos",
  summary: "List todos, filtered by due window and/or status",
  tags: ["Todos"],
  security: cookieAuth,
  parameters: [
    queryParam("due", { type: "string", enum: ["overdue", "today", "this_week", "later"] }),
    queryParam("status", { type: "string", enum: ["pending", "done"] }),
  ],
  responses: {
    200: jsonResponse("Todos", {
      type: "object",
      properties: { todos: todoArray },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/todos",
  summary: "Create a todo",
  tags: ["Todos"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["title"],
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            priority: { type: "string", enum: ["low", "medium", "high"] },
            dueDate: { type: "string", format: "date-time" },
            recurrenceType: { type: "string" },
            recurrenceInterval: { type: "integer" },
            recurrenceDays: { type: "string" },
          },
        },
      },
    },
  },
  responses: { 201: jsonResponse("Todo created", ref("Todo")), 400: badRequest, 401: unauthorized },
})

registerRoute({
  method: "PATCH",
  path: "/api/todos/:id",
  summary: "Update a todo",
  tags: ["Todos"],
  security: cookieAuth,
  parameters: [idSchema()],
  requestBody: {
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            status: { type: "string", enum: ["pending", "done"] },
            priority: { type: "string", enum: ["low", "medium", "high"] },
            dueDate: { type: "string", format: "date-time", nullable: true },
          },
        },
      },
    },
  },
  responses: { 200: jsonResponse("Todo updated", ref("Todo")), 401: unauthorized, 404: notFound },
})

registerRoute({
  method: "DELETE",
  path: "/api/todos/:id",
  summary: "Delete a todo",
  tags: ["Todos"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Deleted" }, 401: unauthorized, 404: notFound },
})

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/search",
  summary: "Full-text search across emails",
  tags: ["Search"],
  security: cookieAuth,
  parameters: [
    queryParam("q", { type: "string" }, "Search query"),
    queryParam("limit", { type: "integer", default: 50 }),
  ],
  responses: {
    200: jsonResponse("Matching emails", {
      type: "object",
      properties: { emails: emailArray },
    }),
    401: unauthorized,
  },
})

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/contacts",
  summary: "List contacts",
  tags: ["Contacts"],
  security: cookieAuth,
  parameters: [
    queryParam("q", { type: "string" }),
    queryParam("limit", { type: "integer", default: 100 }),
    queryParam("offset", { type: "integer", default: 0 }),
  ],
  responses: {
    200: jsonResponse("Contacts", {
      type: "object",
      properties: {
        contacts: contactArray,
        limit: { type: "integer" },
        offset: { type: "integer" },
      },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "GET",
  path: "/api/contacts/:id",
  summary: "Get a contact with its related emails",
  tags: ["Contacts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: {
    200: jsonResponse("Contact detail", {
      type: "object",
      properties: { contact: ref("Contact"), emails: emailArray },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "POST",
  path: "/api/contacts",
  summary: "Create a contact",
  tags: ["Contacts"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["email"],
          properties: {
            email: { type: "string", format: "email" },
            name: { type: "string" },
          },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Contact created", {
      type: "object",
      properties: { success: { type: "boolean" }, contact: ref("Contact") },
    }),
    400: badRequest,
    401: unauthorized,
  },
})

registerRoute({
  method: "PATCH",
  path: "/api/contacts/:id",
  summary: "Update a contact",
  tags: ["Contacts"],
  security: cookieAuth,
  parameters: [idSchema()],
  requestBody: {
    content: {
      "application/json": {
        schema: { type: "object", properties: { name: { type: "string" } } },
      },
    },
  },
  responses: {
    200: jsonResponse("Contact updated", {
      type: "object",
      properties: { success: { type: "boolean" }, contact: ref("Contact") },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "DELETE",
  path: "/api/contacts/:id",
  summary: "Delete a contact",
  tags: ["Contacts"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Deleted" }, 401: unauthorized, 404: notFound },
})

// ---------------------------------------------------------------------------
// Deals
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/deals/pipelines",
  summary: "Get pipelines, stages, and deals",
  tags: ["Deals"],
  security: cookieAuth,
  responses: {
    200: jsonResponse("Pipeline board", {
      type: "object",
      properties: {
        pipelines: arrayOf(ref("Pipeline")),
        stages: arrayOf(ref("PipelineStage")),
        deals: arrayOf(ref("Deal")),
      },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/deals/pipelines",
  summary: "Create a pipeline",
  tags: ["Deals"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string" }, stages: arrayOf({ type: "string" }) },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Pipeline created", {
      type: "object",
      properties: { success: { type: "boolean" }, id: { type: "integer" } },
    }),
    400: badRequest,
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/deals/pipelines/:id/stages",
  summary: "Add a stage to a pipeline",
  tags: ["Deals"],
  security: cookieAuth,
  parameters: [idSchema()],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string" } },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Stage created", {
      type: "object",
      properties: { success: { type: "boolean" }, stage: ref("PipelineStage") },
    }),
    400: badRequest,
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "GET",
  path: "/api/deals",
  summary: "List deals",
  tags: ["Deals"],
  security: cookieAuth,
  responses: {
    200: jsonResponse("Deals", {
      type: "object",
      properties: { deals: arrayOf(ref("Deal")) },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "POST",
  path: "/api/deals",
  summary: "Create a deal",
  tags: ["Deals"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["name", "contactId"],
          properties: {
            name: { type: "string" },
            value: { type: "number" },
            contactId: { type: "integer" },
            stageId: { type: "integer" },
            pipelineId: { type: "integer" },
          },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Deal created", {
      type: "object",
      properties: { success: { type: "boolean" }, deal: ref("Deal") },
    }),
    400: badRequest,
    401: unauthorized,
  },
})

registerRoute({
  method: "PATCH",
  path: "/api/deals/:id",
  summary: "Update a deal (name, value, stage, contact)",
  tags: ["Deals"],
  security: cookieAuth,
  parameters: [idSchema()],
  requestBody: {
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            name: { type: "string" },
            value: { type: "number", nullable: true },
            stageId: { type: "integer" },
            contactId: { type: "integer" },
          },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Deal updated", {
      type: "object",
      properties: { success: { type: "boolean" }, deal: ref("Deal") },
    }),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "DELETE",
  path: "/api/deals/:id",
  summary: "Delete a deal",
  tags: ["Deals"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Deleted" }, 401: unauthorized, 404: notFound },
})

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/events",
  summary: "List events",
  tags: ["Events"],
  security: cookieAuth,
  responses: { 200: jsonResponse("Events", eventArray), 401: unauthorized },
})

registerRoute({
  method: "POST",
  path: "/api/events",
  summary: "Create an event",
  tags: ["Events"],
  security: cookieAuth,
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["name"],
          properties: {
            emoji: { type: "string" },
            name: { type: "string" },
            desc: { type: "string" },
            destination: { type: "string" },
            altDestination: { type: "string" },
          },
        },
      },
    },
  },
  responses: {
    201: jsonResponse("Event created", ref("CalendarEvent")),
    400: badRequest,
    401: unauthorized,
  },
})

registerRoute({
  method: "PUT",
  path: "/api/events/:id",
  summary: "Update an event",
  tags: ["Events"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: {
    200: jsonResponse("Event updated", ref("CalendarEvent")),
    401: unauthorized,
    404: notFound,
  },
})

registerRoute({
  method: "DELETE",
  path: "/api/events/:id",
  summary: "Delete an event",
  tags: ["Events"],
  security: cookieAuth,
  parameters: [idSchema()],
  responses: { 200: { description: "Deleted" }, 401: unauthorized, 404: notFound },
})

// ---------------------------------------------------------------------------
// Plugins (admin)
// ---------------------------------------------------------------------------
registerRoute({
  method: "GET",
  path: "/api/admin/plugins",
  summary: "List plugins and their per-tenant state",
  tags: ["Plugins"],
  security: cookieAuth,
  responses: {
    200: jsonResponse("Plugins", {
      type: "object",
      properties: {
        plugins: arrayOf({
          type: "object",
          properties: {
            name: { type: "string" },
            version: { type: "string" },
            enabled: { type: "boolean" },
            values: { type: "object" },
          },
        }),
      },
    }),
    401: unauthorized,
  },
})

registerRoute({
  method: "PATCH",
  path: "/api/admin/plugins/:name",
  summary: "Enable/disable a plugin and update its config",
  tags: ["Plugins"],
  security: cookieAuth,
  parameters: [idSchema("name")],
  requestBody: {
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            enabled: { type: "boolean" },
            config: { type: "object" },
          },
        },
      },
    },
  },
  responses: {
    200: jsonResponse("Updated", {
      type: "object",
      properties: {
        success: { type: "boolean" },
        name: { type: "string" },
        enabled: { type: "boolean" },
      },
    }),
    401: unauthorized,
    404: notFound,
  },
})

export { ErrorSchema }

registerRoute({
  method: "GET",
  path: "/api/calendar/events",
  summary: "List synced mail-server calendar events",
  description:
    "Read-only events pulled from JMAP. Optional `from`/`to` ISO timestamps bound the start time.",
  tags: ["Calendar"],
  security: cookieAuth,
  parameters: [
    queryParam("from", { type: "string", format: "date-time" }),
    queryParam("to", { type: "string", format: "date-time" }),
  ],
  responses: { 200: { description: "Events" }, 401: unauthorized },
})

registerRoute({
  method: "GET",
  path: "/api/calendar/calendars",
  summary: "List synced mail-server calendars",
  tags: ["Calendar"],
  security: cookieAuth,
  responses: { 200: { description: "Calendars" }, 401: unauthorized },
})

registerRoute({
  method: "GET",
  path: "/api/address-book",
  summary: "List synced mail-server contacts",
  tags: ["Contacts"],
  security: cookieAuth,
  parameters: [queryParam("q", { type: "string" })],
  responses: { 200: { description: "Address book contacts" }, 401: unauthorized },
})

registerRoute({
  method: "GET",
  path: "/api/leads",
  summary: "List hot leads from Explee",
  description: "Personal CRM entries pulled from the Explee hot-leads feed.",
  tags: ["Leads"],
  security: cookieAuth,
  parameters: [queryParam("q", { type: "string" }), queryParam("limit", { type: "integer" })],
  responses: { 200: { description: "Hot leads" }, 401: unauthorized },
})

registerRoute({
  method: "POST",
  path: "/api/leads/sync",
  summary: "Pull hot leads now",
  description: "The same run the 10-minute cron performs; idempotent on person_id.",
  tags: ["Leads"],
  security: cookieAuth,
  responses: { 200: { description: "Sync result" }, 401: unauthorized, 502: badRequest },
})
