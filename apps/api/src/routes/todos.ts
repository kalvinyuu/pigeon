import { Hono } from "hono";
import { eq, and, asc, desc, or, SQL } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js";

const todos = new Hono();

function computeNextDue(
  dueDate: Date | null,
  type: string,
  interval: number,
  days: string | null
): Date | null {
  if (!dueDate || type === "none") return null;
  const next = new Date(dueDate);
  switch (type) {
    case "hourly":
      next.setHours(next.getHours() + interval);
      break;
    case "daily":
      next.setDate(next.getDate() + interval);
      break;
    case "weekly":
      next.setDate(next.getDate() + interval * 7);
      break;
    case "monthly":
      next.setMonth(next.getMonth() + interval);
      break;
    case "custom": {
      if (!days) return null;
      const dayNums = days.split(",").map(Number).filter((n) => !isNaN(n));
      if (dayNums.length === 0) return null;
      const currentDay = next.getDay();
      let found = dayNums.find((d) => d > currentDay);
      if (!found) found = dayNums[0];
      const daysUntil =
        found > currentDay ? found - currentDay : 7 - currentDay + found;
      next.setDate(next.getDate() + daysUntil);
      break;
    }
  }
  return next;
}

todos.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const status = c.req.query("status");
  const due = c.req.query("due");

  const conditions: (SQL | undefined)[] = [
    eq(schema.todos.userId, userId),
    tenantFilter(schema.todos.tenantId, tenantId),
  ];

  if (status === "pending" || status === "done") {
    conditions.push(eq(schema.todos.status, status));
  }

  const now = new Date();
  if (due === "overdue") {
    conditions.push(
      eq(schema.todos.status, "pending") as any,
    );
    // overdue = due_date < now and status = 'pending' - need raw SQL
    const rows = await db
      .select()
      .from(schema.todos)
      .where(
        and(
          eq(schema.todos.userId, userId),
          tenantFilter(schema.todos.tenantId, tenantId),
          eq(schema.todos.status, "pending"),
        ),
      )
      .orderBy(
        asc(schema.todos.dueDate),
        desc(schema.todos.createdAt),
      )
      .limit(200);
    
    const overdue = rows.filter(
      (r) => r.dueDate && new Date(r.dueDate) < now,
    );
    return c.json({ todos: overdue });
  }

  if (due === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    // Filter in-memory for date range
    const rows = await db
      .select()
      .from(schema.todos)
      .where(
        and(
          eq(schema.todos.userId, userId),
          tenantFilter(schema.todos.tenantId, tenantId),
        ),
      )
      .orderBy(
        asc(schema.todos.dueDate),
        desc(schema.todos.createdAt),
      )
      .limit(200);
    const today = rows.filter(
      (r) => r.dueDate && r.dueDate >= start && r.dueDate < end,
    );
    return c.json({ todos: today });
  }

  if (due === "this_week") {
    const dayOfWeek = now.getDay();
    const weekStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - dayOfWeek,
    );
    const weekEnd = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + (7 - dayOfWeek),
    );
    const rows = await db
      .select()
      .from(schema.todos)
      .where(
        and(
          eq(schema.todos.userId, userId),
          tenantFilter(schema.todos.tenantId, tenantId),
        ),
      )
      .orderBy(
        asc(schema.todos.dueDate),
        desc(schema.todos.createdAt),
      )
      .limit(200);
    const thisWeek = rows.filter(
      (r) => r.dueDate && r.dueDate >= weekStart && r.dueDate < weekEnd,
    );
    return c.json({ todos: thisWeek });
  }

  const rows = await db
    .select()
    .from(schema.todos)
    .where(and(...(conditions.filter(Boolean) as SQL[])))
    .orderBy(asc(schema.todos.dueDate), desc(schema.todos.createdAt))
    .limit(200);

  return c.json({ todos: rows });
});

todos.post("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const {
    title,
    description,
    priority,
    dueDate,
    recurrenceType,
    recurrenceInterval,
    recurrenceDays,
  } = await c.req.json();
  if (!title?.trim()) return c.json({ error: "title is required" }, 400);

  const id = crypto.randomUUID();
  await db.insert(schema.todos).values({
    id,
    userId,
    title: title.trim(),
    description: description || null,
    status: "pending",
    priority: priority || "medium",
    dueDate: dueDate || null,
    recurrenceType: recurrenceType || "none",
    recurrenceInterval: recurrenceInterval || 1,
    recurrenceDays: recurrenceDays || null,
    tenantId,
  });

  const rows = await db
    .select()
    .from(schema.todos)
    .where(eq(schema.todos.id, id))
    .limit(1);
  return c.json({ success: true, todo: rows[0] });
});

todos.patch("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(schema.todos)
    .where(
      and(eq(schema.todos.id, id), eq(schema.todos.userId, userId)),
    )
    .limit(1);

  if (existing.length === 0) return c.json({ error: "Todo not found" }, 404);
  const current = existing[0];

  const {
    title,
    description,
    status,
    priority,
    dueDate,
    recurrenceType,
    recurrenceInterval,
    recurrenceDays,
  } = await c.req.json();

  const updates: Record<string, any> = {};
  if (typeof title === "string") updates.title = title.trim();
  if (description !== undefined) updates.description = description;
  if (status === "pending" || status === "done") updates.status = status;
  if (priority) updates.priority = priority;
  if (dueDate !== undefined) updates.dueDate = dueDate;
  if (recurrenceType) updates.recurrenceType = recurrenceType;
  if (typeof recurrenceInterval === "number")
    updates.recurrenceInterval = recurrenceInterval;
  if (recurrenceDays !== undefined) updates.recurrenceDays = recurrenceDays;

  if (Object.keys(updates).length > 0) {
    await db.update(schema.todos).set(updates).where(eq(schema.todos.id, id));
  }

  // recurrence_type defaults to "none" in the schema but is nullable in the
  // column type, so treat a missing value as "none" (no repeat).
  const currentRecurrence = current.recurrenceType ?? "none";
  if (status === "done" && currentRecurrence !== "none") {
    const nextDue = computeNextDue(
      current.dueDate ? new Date(current.dueDate) : null,
      currentRecurrence,
      current.recurrenceInterval ?? 1,
      current.recurrenceDays ?? null,
    );
    if (nextDue) {
      const nextId = crypto.randomUUID();
      await db.insert(schema.todos).values({
        id: nextId,
        userId,
        title: current.title,
        description: current.description,
        status: "pending",
        priority: current.priority,
        dueDate: nextDue,
        recurrenceType: currentRecurrence,
        recurrenceInterval: current.recurrenceInterval ?? 1,
        recurrenceDays: current.recurrenceDays,
        tenantId,
      });
    }
  }

  const rows = await db
    .select()
    .from(schema.todos)
    .where(eq(schema.todos.id, id))
    .limit(1);
  return c.json({ success: true, todo: rows[0] });
});

todos.delete("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(schema.todos)
    .where(
      and(eq(schema.todos.id, id), eq(schema.todos.userId, userId)),
    )
    .limit(1);

  if (existing.length === 0) return c.json({ error: "Todo not found" }, 404);

  await db.delete(schema.todos).where(eq(schema.todos.id, id));
  return c.json({ success: true });
});

export default todos;
