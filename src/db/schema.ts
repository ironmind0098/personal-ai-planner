import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ============================================================================
// JSONB Types
// ============================================================================

export interface TenantConfig {
  default_language: "fa" | "en";
  direction: "rtl" | "ltr";
  brand_color?: string;
  coach_name?: string;
  features?: {
    replan_from_now?: boolean;
    weekly_summary?: boolean;
  };
}

export interface UserReminderSettings {
  enabled: boolean;
  morning_time: string; // e.g. "09:00"
  midday_time: string; // e.g. "14:00"
  evening_time: string; // e.g. "21:00"
}

export interface UserPreferences {
  peak_energy_hours: string[]; // e.g. ["09:00-12:00", "16:00-18:00"]
  strictness_level: "gentle" | "balanced" | "firm";
  off_days: string[]; // e.g. ["friday"]
  reminders?: UserReminderSettings;
}

// ============================================================================
// PostgreSQL Enums
// ============================================================================

export const goalStatusEnum = pgEnum("goal_status", [
  "active",
  "paused",
  "completed",
]);

export const goalHorizonEnum = pgEnum("goal_horizon", [
  "daily",
  "weekly",
  "monthly",
  "yearly",
]);

export const energyLevelEnum = pgEnum("energy_level", [
  "low",
  "medium",
  "high",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "pending",
  "done",
  "postponed",
  "dropped",
]);

export const memoryTypeEnum = pgEnum("memory_type", [
  "pattern",
  "rule",
  "decision",
  "weekly_summary",
]);

export const chatRoleEnum = pgEnum("chat_role", ["user", "assistant"]);

// ============================================================================
// Tables
// ============================================================================

export const tenants = pgTable("tenants", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  personaPrompt: text("persona_prompt").notNull(),
  config: jsonb("config")
    .$type<TenantConfig>()
    .notNull()
    .default(sql`'{"default_language":"fa","direction":"rtl"}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    passwordHash: text("password_hash"),
    timezone: text("timezone").notNull().default("Asia/Tehran"),
    preferences: jsonb("preferences")
      .$type<UserPreferences>()
      .notNull()
      .default(
        sql`'{"peak_energy_hours":["09:00-12:00"],"strictness_level":"balanced","off_days":["friday"]}'::jsonb`
      ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("users_tenant_id_idx").on(table.tenantId),
    uniqueIndex("users_tenant_email_uidx").on(table.tenantId, table.email),
  ]
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_uidx").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
  ]
);

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => goals.id, {
      onDelete: "set null",
    }),
    horizon: goalHorizonEnum("horizon").notNull().default("monthly"),
    title: text("title").notNull(),
    category: text("category").notNull(),
    priority: smallint("priority").notNull().default(3),
    whyItMatters: text("why_it_matters").notNull(),
    targetDate: date("target_date"),
    status: goalStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("goals_user_id_status_idx").on(table.userId, table.status),
    index("goals_user_horizon_idx").on(table.userId, table.horizon, table.status),
    check("goals_priority_range", sql`${table.priority} BETWEEN 1 AND 5`),
  ]
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id").references(() => goals.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    scheduledDate: date("scheduled_date").notNull(),
    startTime: time("start_time"),
    estimatedMinutes: integer("estimated_minutes").notNull(),
    energyLevel: energyLevelEnum("energy_level").notNull().default("medium"),
    isFixed: boolean("is_fixed").notNull().default(false),
    status: taskStatusEnum("status").notNull().default("pending"),
    postponeCount: integer("postpone_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("tasks_user_date_idx").on(table.userId, table.scheduledDate),
    index("tasks_goal_id_idx").on(table.goalId),
    check("tasks_estimated_minutes_positive", sql`${table.estimatedMinutes} > 0`),
    check("tasks_postpone_count_non_negative", sql`${table.postponeCount} >= 0`),
  ]
);

export const dailyLogs = pgTable(
  "daily_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    wakeUpTime: time("wake_up_time"),
    energyScore: smallint("energy_score").notNull(),
    availableMinutes: integer("available_minutes").notNull(),
    summary: text("summary"),
    deviationReason: text("deviation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("daily_logs_user_date_uidx").on(table.userId, table.date),
    check("daily_logs_energy_score_range", sql`${table.energyScore} BETWEEN 1 AND 10`),
    check(
      "daily_logs_available_minutes_non_negative",
      sql`${table.availableMinutes} >= 0`
    ),
  ]
);

export const memoryNotes = pgTable(
  "memory_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    memoryType: memoryTypeEnum("memory_type").notNull(),
    content: text("content").notNull(),
    importance: smallint("importance").notNull().default(3),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("memory_notes_user_type_idx").on(table.userId, table.memoryType),
    check(
      "memory_notes_importance_range",
      sql`${table.importance} BETWEEN 1 AND 5`
    ),
  ]
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    role: chatRoleEnum("role").notNull(),
    content: text("content").notNull(),
    isVoice: boolean("is_voice").notNull().default(false),
    changes: jsonb("changes")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("chat_messages_user_date_idx").on(
      table.userId,
      table.date,
      table.createdAt
    ),
  ]
);

// ============================================================================
// Relations
// ============================================================================

export const tenantsRelations = relations(tenants, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [users.tenantId],
    references: [tenants.id],
  }),
  goals: many(goals),
  tasks: many(tasks),
  dailyLogs: many(dailyLogs),
  memoryNotes: many(memoryNotes),
  chatMessages: many(chatMessages),
  sessions: many(sessions),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  user: one(users, {
    fields: [chatMessages.userId],
    references: [users.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
  tenant: one(tenants, {
    fields: [sessions.tenantId],
    references: [tenants.id],
  }),
}));

export const goalsRelations = relations(goals, ({ one, many }) => ({
  user: one(users, {
    fields: [goals.userId],
    references: [users.id],
  }),
  parent: one(goals, {
    fields: [goals.parentId],
    references: [goals.id],
    relationName: "goal_hierarchy",
  }),
  children: many(goals, {
    relationName: "goal_hierarchy",
  }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one }) => ({
  user: one(users, {
    fields: [tasks.userId],
    references: [users.id],
  }),
  goal: one(goals, {
    fields: [tasks.goalId],
    references: [goals.id],
  }),
}));

export const dailyLogsRelations = relations(dailyLogs, ({ one }) => ({
  user: one(users, {
    fields: [dailyLogs.userId],
    references: [users.id],
  }),
}));

export const memoryNotesRelations = relations(memoryNotes, ({ one }) => ({
  user: one(users, {
    fields: [memoryNotes.userId],
    references: [users.id],
  }),
}));

// ============================================================================
// Inferred Types
// ============================================================================

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Goal = typeof goals.$inferSelect;
export type NewGoal = typeof goals.$inferInsert;

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;

export type DailyLog = typeof dailyLogs.$inferSelect;
export type NewDailyLog = typeof dailyLogs.$inferInsert;

export type MemoryNote = typeof memoryNotes.$inferSelect;
export type NewMemoryNote = typeof memoryNotes.$inferInsert;

export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;

export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type NewChatMessageRow = typeof chatMessages.$inferInsert;
