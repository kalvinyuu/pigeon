import type { OpenApiSchema, SecurityRequirement } from "@shopg41/openapi";

export const ErrorSchema: OpenApiSchema = {
  type: "object",
  required: ["error"],
  properties: {
    error: { type: "string", description: "Human-readable error message" },
  },
};

export const EmailAccount: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    email: { type: "string" },
    domain: { type: "string" },
    isCatchAll: { type: "boolean" },
    isVerified: { type: "boolean" },
    createdAt: { type: "string", nullable: true },
    updatedAt: { type: "string", nullable: true },
  },
};

export const Folder: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    accountId: { type: "string" },
    name: { type: "string" },
    parentId: { type: "string", nullable: true },
    syncUid: { type: "integer", nullable: true },
    messageCount: { type: "integer", nullable: true },
    unreadCount: { type: "integer", nullable: true },
    createdAt: { type: "string", nullable: true },
    updatedAt: { type: "string", nullable: true },
  },
};

export const Attachment: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    emailId: { type: "string" },
    filename: { type: "string" },
    contentType: { type: "string", nullable: true },
    size: { type: "integer", nullable: true },
    cid: { type: "string", nullable: true },
  },
};

export const Email: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    accountId: { type: "string" },
    folderId: { type: "string", nullable: true },
    messageId: { type: "string", nullable: true },
    fromName: { type: "string", nullable: true },
    fromAddress: { type: "string" },
    toName: { type: "string", nullable: true },
    toAddress: { type: "string" },
    cc: { type: "string", nullable: true },
    bcc: { type: "string", nullable: true },
    replyTo: { type: "string", nullable: true },
    subject: { type: "string", nullable: true },
    preview: { type: "string", nullable: true },
    isRead: { type: "boolean" },
    isStarred: { type: "boolean" },
    isDeleted: { type: "boolean" },
    isDraft: { type: "boolean" },
    receivedAt: { type: "string", nullable: true },
    size: { type: "integer", nullable: true },
  },
};

export const Thread: OpenApiSchema = {
  type: "object",
  properties: {
    threadId: { type: "string" },
    subject: { type: "string", nullable: true },
    preview: { type: "string", nullable: true },
    fromAddress: { type: "string" },
    fromName: { type: "string", nullable: true },
    toAddress: { type: "string" },
    toName: { type: "string", nullable: true },
    isRead: { type: "boolean" },
    lastReceivedAt: { type: "string", nullable: true },
    lastEmailId: { type: "string" },
    messageCount: { type: "integer" },
  },
};

export const ThreadMessage: OpenApiSchema = {
  allOf: [{ $ref: "#/components/schemas/Email" }],
  properties: {
    bodyText: { type: "string" },
    bodyHtml: { type: "string" },
    inReplyTo: { type: "string", nullable: true },
    threadId: { type: "string", nullable: true },
  },
};

export const Todo: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    userId: { type: "string" },
    noteId: { type: "string", nullable: true },
    title: { type: "string" },
    description: { type: "string", nullable: true },
    status: { type: "string", enum: ["pending", "done"] },
    priority: { type: "string", enum: ["low", "medium", "high"] },
    dueDate: { type: "string", nullable: true },
    recurrenceType: {
      type: "string",
      enum: ["none", "hourly", "daily", "weekly", "monthly", "custom"],
    },
    recurrenceInterval: { type: "integer" },
    recurrenceDays: { type: "string", nullable: true },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
  },
};

export const Contact: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    tenantId: { type: "integer", nullable: true },
    email: { type: "string" },
    name: { type: "string", nullable: true },
    source: { type: "string", nullable: true },
    originalEmailId: { type: "string", nullable: true },
    lastActivity: { type: "string", nullable: true },
    createdAt: { type: "string", nullable: true },
    updatedAt: { type: "string", nullable: true },
  },
};

export const Pipeline: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    tenantId: { type: "integer", nullable: true },
    name: { type: "string" },
    createdAt: { type: "string", nullable: true },
    updatedAt: { type: "string", nullable: true },
  },
};

export const PipelineStage: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    pipelineId: { type: "integer" },
    name: { type: "string" },
    displayOrder: { type: "integer" },
    tenantId: { type: "integer", nullable: true },
    createdAt: { type: "string", nullable: true },
  },
};

export const Deal: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    pipelineId: { type: "integer" },
    stageId: { type: "integer" },
    contactId: { type: "integer" },
    name: { type: "string" },
    value: { type: "number", nullable: true },
    tenantId: { type: "integer", nullable: true },
    createdAt: { type: "string", nullable: true },
    updatedAt: { type: "string", nullable: true },
  },
};

export const CalendarEvent: OpenApiSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    tenantId: { type: "integer", nullable: true },
    emoji: { type: "string", nullable: true },
    name: { type: "string" },
    desc: { type: "string", nullable: true },
    destination: { type: "string", nullable: true },
    altDestination: { type: "string", nullable: true },
    createdAt: { type: "string", nullable: true },
  },
};

export const componentSchemas: Record<string, OpenApiSchema> = {
  Email,
  EmailAccount,
  Folder,
  Attachment,
  Thread,
  ThreadMessage,
  Todo,
  Contact,
  Pipeline,
  PipelineStage,
  Deal,
  CalendarEvent,
  Error: ErrorSchema,
};

export const cookieAuth: SecurityRequirement[] = [{ cookieAuth: [] }];
