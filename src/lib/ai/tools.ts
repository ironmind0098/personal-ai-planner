import { type FunctionDeclaration, Type } from "@google/genai";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  dailyLogs,
  db,
  goals,
  memoryNotes,
  tasks,
  tenants,
  users,
} from "@/db";
import {
  formatJalaliFull,
  formatJalaliShort,
  formatPersianTime,
  getUpcomingJalaliDays,
  toPersianDigits,
} from "@/lib/jalali";

export interface AgentContext {
  tenantId: string;
  userId: string;
  timezone: string;
}

export interface ToolExecutionResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  changeSummary?: string;
}

// ============================================================================
// Date / Time Helpers
// ============================================================================

export function getLocalDateString(
  timezone: string,
  now: Date = new Date()
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getLocalTimeString(
  timezone: string,
  now: Date = new Date()
): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = parts.find((p) => p.type === "hour")?.value ?? "09";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

function addDaysToDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 9 * 60;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function deriveEnergyLevel(
  energyLevel?: "low" | "medium" | "high",
  energyScore?: number
): "low" | "medium" | "high" {
  if (energyLevel) return energyLevel;
  if (typeof energyScore === "number") {
    if (energyScore <= 4) return "low";
    if (energyScore <= 7) return "medium";
    return "high";
  }
  return "medium";
}

// ============================================================================
// Gemini Function Declarations
// ============================================================================

export const agentToolDeclarations: FunctionDeclaration[] = [
  {
    name: "get_user_context",
    description:
      "دریافت پروفایل کاربر، تنظیمات، اهداف فعال، کارهای امروز، لاگ امروز و ۱۰ مورد از مهم‌ترین یادداشت‌های حافظه (memory_notes). قبل از هر برنامه‌ریزی یا بازچینی باید ابتدا این ابزار صدا زده شود.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description:
            "تاریخ مورد نظر با فرمت YYYY-MM-DD. اگر ارسال نشود، تاریخ امروز بر اساس منطقه زمانی کاربر استفاده می‌شود.",
        },
      },
    },
  },
  {
    name: "create_or_update_tasks",
    description:
      "افزودن یک یا چند کار جدید یا ویرایش کارهای موجود (تغییر عنوان، زمان‌بندی، مدت، سطح انرژی یا تغییر وضعیت به pending/done/postponed/dropped). هنگام تغییر وضعیت به postponed، شمارنده postpone_count به صورت خودکار افزایش می‌یابد.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tasks: {
          type: Type.ARRAY,
          description: "لیست کارهایی که باید ایجاد یا ویرایش شوند.",
          items: {
            type: Type.OBJECT,
            properties: {
              id: {
                type: Type.STRING,
                description:
                  "شناسه UUID کار برای ویرایش. اگر ارسال نشود، کار جدید ساخته می‌شود.",
              },
              title: {
                type: Type.STRING,
                description: "عنوان کار (برای ساخت کار جدید الزامی است).",
              },
              goal_id: {
                type: Type.STRING,
                description: "شناسه UUID هدف مرتبط (اختیاری).",
              },
              scheduled_date: {
                type: Type.STRING,
                description: "تاریخ انجام با فرمت YYYY-MM-DD.",
              },
              start_time: {
                type: Type.STRING,
                description: "ساعت شروع پیشنهادی با فرمت HH:MM (اختیاری).",
              },
              estimated_minutes: {
                type: Type.INTEGER,
                description: "مدت زمان تخمینی به دقیقه (بزرگ‌تر از ۰).",
              },
              energy_level: {
                type: Type.STRING,
                enum: ["low", "medium", "high"],
                description: "میزان انرژی مورد نیاز برای این کار.",
              },
              is_fixed: {
                type: Type.BOOLEAN,
                description:
                  "آیا این کار یک قرار/جلسه/کلاس با ساعت ثابت و غیرقابل جابه‌جایی در بازچینی است؟ (پیش‌فرض false).",
              },
              status: {
                type: Type.STRING,
                enum: ["pending", "done", "postponed", "dropped"],
                description: "وضعیت کار.",
              },
            },
          },
        },
      },
      required: ["tasks"],
    },
  },
  {
    name: "replan_today",
    description:
      "بازچینی واقع‌بینانه برنامه باقی‌مانده امروز از «همین لحظه» بر اساس ساعت فعلی، زمان آزاد باقی‌مانده و سطح انرژی کاربر. کارهای اولویت‌دار در زمان باقی‌مانده چیده می‌شوند و کارهای کم‌اولویت یا اضافه به فردا منتقل (postponed) یا حذف (dropped) می‌شوند.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        current_time: {
          type: Type.STRING,
          description: "ساعت فعلی با فرمت HH:MM (در صورت نبود، ساعت فعلی سیستم).",
        },
        remaining_available_minutes: {
          type: Type.INTEGER,
          description: "زمان مفید باقی‌مانده امروز به دقیقه (عدد صحیح >= 0).",
        },
        energy_score: {
          type: Type.INTEGER,
          description: "امتیاز انرژی فعلی کاربر از ۱ تا ۱۰ (اختیاری).",
        },
        energy_level: {
          type: Type.STRING,
          enum: ["low", "medium", "high"],
          description: "سطح انرژی فعلی کاربر (low/medium/high).",
        },
        deviation_reason: {
          type: Type.STRING,
          description:
            "علت به هم خوردن برنامه (مثلاً دیر بیدار شدن یا کار فوری پیش‌بینی‌نشده).",
        },
        keep_task_ids: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "شناسه UUID کارهایی که کاربر یا ایجنت می‌خواهد حتماً در اولویت امروز بمانند.",
        },
        drop_task_ids: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "شناسه UUID کارهایی که باید امروز حذف (dropped) شوند.",
        },
        date: {
          type: Type.STRING,
          description: "تاریخ مورد نظر با فرمت YYYY-MM-DD (پیش‌فرض: امروز).",
        },
      },
      required: ["remaining_available_minutes"],
    },
  },
  {
    name: "upsert_goal",
    description:
      "ساخت هدف جدید (روزانه، هفتگی، ماهانه یا سالانه) یا ویرایش هدف موجود و چرایی آن. اهداف کوچک‌تر را می‌توان با parent_id به هدف سطح بالاتر متصل کرد.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: {
          type: Type.STRING,
          description: "شناسه UUID هدف برای ویرایش (در صورت نبود، هدف جدید ساخته می‌شود).",
        },
        parent_id: {
          type: Type.STRING,
          description:
            "شناسه UUID هدف سطح بالاتر (مثلاً هدف ماهانه برای یک هدف هفتگی، یا هدف سالانه برای یک هدف ماهانه).",
        },
        horizon: {
          type: Type.STRING,
          enum: ["daily", "weekly", "monthly", "yearly"],
          description: "افق زمانی هدف: روزانه (daily)، هفتگی (weekly)، ماهانه (monthly) یا سالانه (yearly).",
        },
        title: {
          type: Type.STRING,
          description: "عنوان هدف.",
        },
        category: {
          type: Type.STRING,
          description: "دسته‌بندی هدف (مثلاً کار، سلامتی، یادگیری، شخصی).",
        },
        priority: {
          type: Type.INTEGER,
          description: "اولویت هدف از ۱ (کمترین) تا ۵ (بیشترین).",
        },
        why_it_matters: {
          type: Type.STRING,
          description: "چرایی و انگیزه عمیق پشت این هدف.",
        },
        target_date: {
          type: Type.STRING,
          description: "تاریخ ددلاین هدف با فرمت YYYY-MM-DD (اختیاری).",
        },
        status: {
          type: Type.STRING,
          enum: ["active", "paused", "completed"],
          description: "وضعیت هدف.",
        },
      },
      required: ["title", "category", "priority", "why_it_matters"],
    },
  },
  {
    name: "save_daily_log",
    description:
      "ثبت یا به‌روزرسانی لاگ وضعیت روزانه کاربر (ساعت بیداری، امتیاز انرژی ۱ تا ۱۰، زمان آزاد امروز، خلاصه شبانه و علت انحراف از برنامه).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: "تاریخ با فرمت YYYY-MM-DD (پیش‌فرض: امروز).",
        },
        wake_up_time: {
          type: Type.STRING,
          description: "ساعت بیداری یا شروع روز با فرمت HH:MM.",
        },
        energy_score: {
          type: Type.INTEGER,
          description: "امتیاز انرژی امروز از ۱ تا ۱۰.",
        },
        available_minutes: {
          type: Type.INTEGER,
          description: "زمان مفید در دسترس امروز به دقیقه.",
        },
        summary: {
          type: Type.STRING,
          description: "خلاصه وضعیت روز یا جمع‌بندی شبانه.",
        },
        deviation_reason: {
          type: Type.STRING,
          description: "علت عقب افتادن یا تغییر برنامه در طول روز.",
        },
      },
    },
  },
  {
    name: "save_memory_note",
    description:
      "ذخیره نکات پایدار و الگوهای رفتاری جدید در حافظه بلندمدت. فقط اطلاعاتی را ذخیره کن که ۳ هفته بعد هم برای برنامه‌ریزی بهتر مفید باشند (نه اتفاقات گذرای امروز).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memory_type: {
          type: Type.STRING,
          enum: ["pattern", "rule", "decision", "weekly_summary"],
          description: "نوع حافظه.",
        },
        content: {
          type: Type.STRING,
          description: "متن کوتاه، دقیق و قابل استفاده در برنامه‌ریزی‌های آینده.",
        },
        importance: {
          type: Type.INTEGER,
          description: "درجه اهمیت از ۱ تا ۵.",
        },
      },
      required: ["memory_type", "content", "importance"],
    },
  },
];

// ============================================================================
// Zod Input Schemas
// ============================================================================

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^\d{2}:\d{2}(:\d{2})?$/;

const getUserContextSchema = z.object({
  date: z.string().regex(dateRegex).optional(),
});

const taskMutationItemSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).optional(),
  goal_id: z.string().uuid().nullable().optional(),
  scheduled_date: z.string().regex(dateRegex).optional(),
  start_time: z.string().regex(timeRegex).nullable().optional(),
  estimated_minutes: z.number().int().positive().optional(),
  energy_level: z.enum(["low", "medium", "high"]).optional(),
  is_fixed: z.boolean().optional(),
  status: z.enum(["pending", "done", "postponed", "dropped"]).optional(),
});

const createOrUpdateTasksSchema = z.object({
  tasks: z.array(taskMutationItemSchema).min(1),
});

const replanTodaySchema = z.object({
  current_time: z.string().regex(timeRegex).optional(),
  remaining_available_minutes: z.number().int().min(0),
  energy_score: z.number().int().min(1).max(10).optional(),
  energy_level: z.enum(["low", "medium", "high"]).optional(),
  deviation_reason: z.string().optional(),
  keep_task_ids: z.array(z.string().uuid()).optional(),
  drop_task_ids: z.array(z.string().uuid()).optional(),
  date: z.string().regex(dateRegex).optional(),
});

const upsertGoalSchema = z.object({
  id: z.string().uuid().optional(),
  parent_id: z.string().uuid().nullable().optional(),
  horizon: z.enum(["daily", "weekly", "monthly", "yearly"]).optional(),
  title: z.string().min(1),
  category: z.string().min(1),
  priority: z.number().int().min(1).max(5),
  why_it_matters: z.string().min(1),
  target_date: z.string().regex(dateRegex).nullable().optional(),
  status: z.enum(["active", "paused", "completed"]).optional(),
});

const saveDailyLogSchema = z.object({
  date: z.string().regex(dateRegex).optional(),
  wake_up_time: z.string().regex(timeRegex).nullable().optional(),
  energy_score: z.number().int().min(1).max(10).optional(),
  available_minutes: z.number().int().min(0).optional(),
  summary: z.string().nullable().optional(),
  deviation_reason: z.string().nullable().optional(),
});

const saveMemoryNoteSchema = z.object({
  memory_type: z.enum(["pattern", "rule", "decision", "weekly_summary"]),
  content: z.string().min(3),
  importance: z.number().int().min(1).max(5),
});

// ============================================================================
// Tool Execution Dispatcher
// ============================================================================

export async function executeAgentTool(
  name: string,
  rawArgs: Record<string, unknown> | undefined,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  try {
    switch (name) {
      case "get_user_context":
        return await handleGetUserContext(rawArgs ?? {}, ctx);
      case "create_or_update_tasks":
        return await handleCreateOrUpdateTasks(rawArgs ?? {}, ctx);
      case "replan_today":
        return await handleReplanToday(rawArgs ?? {}, ctx);
      case "upsert_goal":
        return await handleUpsertGoal(rawArgs ?? {}, ctx);
      case "save_daily_log":
        return await handleSaveDailyLog(rawArgs ?? {}, ctx);
      case "save_memory_note":
        return await handleSaveMemoryNote(rawArgs ?? {}, ctx);
      default:
        return { ok: false, error: `ابزار ناشناخته: ${name}` };
    }
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? `ورودی نامعتبر: ${err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(" | ")}`
        : err instanceof Error
          ? err.message
          : "خطای ناشناخته در اجرای ابزار";
    return { ok: false, error: message };
  }
}

// ============================================================================
// Individual Tool Handlers
// ============================================================================

async function handleGetUserContext(
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  const args = getUserContextSchema.parse(rawArgs);

  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, ctx.userId), eq(users.tenantId, ctx.tenantId)))
    .limit(1);

  if (!userRow) {
    return {
      ok: false,
      error: "کاربر مورد نظر در این فضای کاری (Tenant) یافت نشد.",
    };
  }

  const [tenantRow] = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      config: tenants.config,
    })
    .from(tenants)
    .where(eq(tenants.id, ctx.tenantId))
    .limit(1);

  const effectiveTimezone = userRow.timezone || ctx.timezone;
  const targetDate = args.date ?? getLocalDateString(effectiveTimezone);
  const currentTime = getLocalTimeString(effectiveTimezone);

  const [activeGoals, todayTasks, todayLogRows, topMemories] =
    await Promise.all([
      db
        .select()
        .from(goals)
        .where(and(eq(goals.userId, ctx.userId), eq(goals.status, "active")))
        .orderBy(desc(goals.priority), asc(goals.createdAt)),
      db
        .select()
        .from(tasks)
        .where(
          and(eq(tasks.userId, ctx.userId), eq(tasks.scheduledDate, targetDate))
        )
        .orderBy(asc(tasks.startTime), asc(tasks.createdAt)),
      db
        .select()
        .from(dailyLogs)
        .where(
          and(
            eq(dailyLogs.userId, ctx.userId),
            eq(dailyLogs.date, targetDate)
          )
        )
        .limit(1),
      db
        .select()
        .from(memoryNotes)
        .where(eq(memoryNotes.userId, ctx.userId))
        .orderBy(desc(memoryNotes.importance), desc(memoryNotes.createdAt))
        .limit(10),
    ]);

  const nowMinutes = parseTimeToMinutes(currentTime);

  const enrichedTodayTasks = todayTasks.map((t) => {
    const startMin = t.startTime ? parseTimeToMinutes(t.startTime) : null;
    const endMin =
      startMin !== null ? startMin + t.estimatedMinutes : null;

    let timeStatus: "upcoming" | "in_progress" | "past_end" | "unscheduled" =
      "unscheduled";
    let elapsedMinutes: number | null = null;
    let minutesUntilStart: number | null = null;
    let unlikelyFinishedByClock = false;
    let timeNoteFa: string | null = null;

    if (startMin !== null && endMin !== null) {
      if (nowMinutes < startMin) {
        timeStatus = "upcoming";
        minutesUntilStart = startMin - nowMinutes;
        if (t.status === "pending") {
          unlikelyFinishedByClock = true;
          timeNoteFa = `هنوز زمان شروع این کار (${formatPersianTime(t.startTime)}) نرسیده است (${toPersianDigits(minutesUntilStart)} دقیقه مانده).`;
        }
      } else if (nowMinutes < endMin) {
        timeStatus = "in_progress";
        elapsedMinutes = nowMinutes - startMin;
        if (
          t.status === "pending" &&
          elapsedMinutes < Math.max(10, t.estimatedMinutes * 0.5)
        ) {
          unlikelyFinishedByClock = true;
          timeNoteFa = `این کار برای ${formatPersianTime(t.startTime)} تا ${formatPersianTime(formatMinutesToTime(endMin))} (${toPersianDigits(t.estimatedMinutes)} دقیقه) است و الان ساعت ${formatPersianTime(currentTime)} است (فقط ${toPersianDigits(elapsedMinutes)} دقیقه از شروع آن گذشته).`;
        }
      } else {
        timeStatus = "past_end";
      }
    }

    return {
      ...t,
      scheduled_date_jalali: formatJalaliShort(
        t.scheduledDate,
        effectiveTimezone
      ),
      start_time_fa: formatPersianTime(t.startTime),
      end_time: endMin !== null ? formatMinutesToTime(endMin) : null,
      end_time_fa:
        endMin !== null ? formatPersianTime(formatMinutesToTime(endMin)) : null,
      time_status: timeStatus,
      elapsed_minutes: elapsedMinutes,
      minutes_until_start: minutesUntilStart,
      unlikely_finished_by_clock: unlikelyFinishedByClock,
      time_note_fa: timeNoteFa,
    };
  });

  const tasksUnlikelyDoneYet = enrichedTodayTasks
    .filter((t) => t.unlikely_finished_by_clock)
    .map((t) => ({
      id: t.id,
      title: t.title,
      start_time_fa: t.start_time_fa,
      end_time_fa: t.end_time_fa,
      estimated_minutes: t.estimatedMinutes,
      time_note_fa: t.time_note_fa,
    }));

  const goalTitleMap = new Map(activeGoals.map((g) => [g.id, g.title]));

  const enrichedGoals = activeGoals.map((g) => ({
    ...g,
    parent_title: g.parentId ? (goalTitleMap.get(g.parentId) ?? null) : null,
    target_date_jalali: g.targetDate
      ? formatJalaliShort(g.targetDate, effectiveTimezone)
      : null,
  }));

  const goalsByHorizon = {
    daily: enrichedGoals.filter((g) => g.horizon === "daily"),
    weekly: enrichedGoals.filter((g) => g.horizon === "weekly"),
    monthly: enrichedGoals.filter((g) => g.horizon === "monthly"),
    yearly: enrichedGoals.filter((g) => g.horizon === "yearly"),
  };

  return {
    ok: true,
    data: {
      current_date: targetDate,
      current_date_jalali: formatJalaliFull(targetDate, effectiveTimezone),
      current_date_jalali_short: formatJalaliShort(
        targetDate,
        effectiveTimezone
      ),
      current_time: currentTime,
      current_time_fa: formatPersianTime(currentTime),
      upcoming_days_jalali: getUpcomingJalaliDays(
        targetDate,
        7,
        effectiveTimezone
      ),
      tenant: tenantRow ?? null,
      user: {
        id: userRow.id,
        name: userRow.name,
        timezone: effectiveTimezone,
        preferences: userRow.preferences,
      },
      goals_by_horizon: goalsByHorizon,
      active_goals: enrichedGoals,
      today_tasks: enrichedTodayTasks,
      tasks_unlikely_done_yet: tasksUnlikelyDoneYet,
      today_daily_log: todayLogRows[0] ?? null,
      memory_notes: topMemories,
    },
  };
}

async function handleCreateOrUpdateTasks(
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  const { tasks: items } = createOrUpdateTasksSchema.parse(rawArgs);
  const today = getLocalDateString(ctx.timezone);

  const created: Array<typeof tasks.$inferSelect> = [];
  const updated: Array<typeof tasks.$inferSelect> = [];

  for (const item of items) {
    if (item.id) {
      const [existing] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, item.id), eq(tasks.userId, ctx.userId)))
        .limit(1);

      if (!existing) {
        continue;
      }

      const isPostponing = item.status === "postponed";

      const [updatedRow] = await db
        .update(tasks)
        .set({
          ...(item.title !== undefined ? { title: item.title } : {}),
          ...(item.goal_id !== undefined ? { goalId: item.goal_id } : {}),
          ...(item.scheduled_date !== undefined
            ? { scheduledDate: item.scheduled_date }
            : {}),
          ...(item.start_time !== undefined
            ? { startTime: item.start_time }
            : {}),
          ...(item.estimated_minutes !== undefined
            ? { estimatedMinutes: item.estimated_minutes }
            : {}),
          ...(item.energy_level !== undefined
            ? { energyLevel: item.energy_level }
            : {}),
          ...(item.is_fixed !== undefined ? { isFixed: item.is_fixed } : {}),
          ...(item.status !== undefined ? { status: item.status } : {}),
          ...(isPostponing
            ? { postponeCount: sql`${tasks.postponeCount} + 1` }
            : {}),
        })
        .where(and(eq(tasks.id, item.id), eq(tasks.userId, ctx.userId)))
        .returning();

      if (updatedRow) updated.push(updatedRow);
    } else {
      if (!item.title || !item.estimated_minutes) {
        return {
          ok: false,
          error:
            "برای ساخت کار جدید، ارسال فیلدهای title و estimated_minutes الزامی است.",
        };
      }

      const [createdRow] = await db
        .insert(tasks)
        .values({
          userId: ctx.userId,
          goalId: item.goal_id ?? null,
          title: item.title,
          scheduledDate: item.scheduled_date ?? today,
          startTime: item.start_time ?? null,
          estimatedMinutes: item.estimated_minutes,
          energyLevel: item.energy_level ?? "medium",
          isFixed: item.is_fixed ?? false,
          status: item.status ?? "pending",
          postponeCount: item.status === "postponed" ? 1 : 0,
        })
        .returning();

      if (createdRow) created.push(createdRow);
    }
  }

  const parts: string[] = [];
  if (created.length > 0) parts.push(`${created.length} کار جدید ثبت شد`);
  if (updated.length > 0) parts.push(`${updated.length} کار به‌روزرسانی شد`);

  return {
    ok: true,
    data: { created, updated },
    changeSummary: parts.join(" و ") || "تغییری در کارها اعمال نشد",
  };
}

async function handleReplanToday(
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  const args = replanTodaySchema.parse(rawArgs);
  const targetDate = args.date ?? getLocalDateString(ctx.timezone);
  const tomorrowDate = addDaysToDate(targetDate, 1);
  const currentTime = args.current_time ?? getLocalTimeString(ctx.timezone);
  const effectiveEnergy = deriveEnergyLevel(
    args.energy_level,
    args.energy_score
  );

  const dropSet = new Set(args.drop_task_ids ?? []);
  const keepSet = new Set(args.keep_task_ids ?? []);

  // Fetch all pending tasks for today
  const pendingTasks = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, ctx.userId),
        eq(tasks.scheduledDate, targetDate),
        eq(tasks.status, "pending")
      )
    );

  // Fetch active goals to score tasks by goal priority
  const goalIds = pendingTasks
    .map((t) => t.goalId)
    .filter((id): id is string => Boolean(id));

  const goalMetaMap = new Map<
    string,
    { priority: number; horizon: "daily" | "weekly" | "monthly" | "yearly" }
  >();
  if (goalIds.length > 0) {
    const linkedGoals = await db
      .select({
        id: goals.id,
        priority: goals.priority,
        horizon: goals.horizon,
      })
      .from(goals)
      .where(and(eq(goals.userId, ctx.userId), inArray(goals.id, goalIds)));
    for (const g of linkedGoals) {
      goalMetaMap.set(g.id, { priority: g.priority, horizon: g.horizon });
    }
  }

  const droppedTasks: Array<typeof tasks.$inferSelect> = [];
  const fixedKeptTasks: Array<typeof tasks.$inferSelect> = [];
  const candidateTasks: Array<typeof tasks.$inferSelect> = [];

  for (const task of pendingTasks) {
    if (dropSet.has(task.id) && !task.isFixed) {
      const [dropped] = await db
        .update(tasks)
        .set({ status: "dropped" })
        .where(and(eq(tasks.id, task.id), eq(tasks.userId, ctx.userId)))
        .returning();
      if (dropped) droppedTasks.push(dropped);
    } else if (task.isFixed && task.startTime) {
      // Fixed events (meetings/classes/appointments) are NEVER shifted or moved
      fixedKeptTasks.push(task);
    } else {
      candidateTasks.push(task);
    }
  }

  // Score candidate tasks by explicit keep, goal priority, energy match, and postpone count
  const energyMatchBonus = (
    taskEnergy: "low" | "medium" | "high",
    userEnergy: "low" | "medium" | "high"
  ): number => {
    if (userEnergy === "low") {
      if (taskEnergy === "low") return 15;
      if (taskEnergy === "medium") return 0;
      return -20;
    }
    if (userEnergy === "medium") {
      if (taskEnergy === "medium") return 10;
      if (taskEnergy === "low") return 5;
      return -5;
    }
    // high user energy
    if (taskEnergy === "high") return 15;
    if (taskEnergy === "medium") return 5;
    return 0;
  };

  const horizonBonusMap: Record<
    "daily" | "weekly" | "monthly" | "yearly",
    number
  > = {
    daily: 25,
    weekly: 15,
    monthly: 8,
    yearly: 4,
  };

  const scored = candidateTasks
    .map((task) => {
      const keepBonus = keepSet.has(task.id) ? 100 : 0;
      const goalMeta = task.goalId ? goalMetaMap.get(task.goalId) : undefined;
      const goalPriority = goalMeta?.priority ?? 2;
      const horizonBonus = goalMeta ? horizonBonusMap[goalMeta.horizon] : 0;
      const eBonus = energyMatchBonus(task.energyLevel, effectiveEnergy);
      const postponeBonus = Math.min(task.postponeCount * 3, 12);
      return {
        task,
        score:
          keepBonus + goalPriority * 10 + horizonBonus + eBonus + postponeBonus,
      };
    })
    .sort((a, b) => b.score - a.score);

  const keptForToday: Array<typeof tasks.$inferSelect> = [];
  const movedToTomorrow: Array<typeof tasks.$inferSelect> = [];

  // Build busy intervals from fixed events so flexible tasks slot cleanly around them
  const nowStartMin = parseTimeToMinutes(currentTime);
  const dayEndMin = 23 * 60 + 30;
  const bufferMinutes = 10;

  const busyIntervals = fixedKeptTasks
    .map((t) => {
      const s = parseTimeToMinutes(t.startTime!);
      const e = Math.min(dayEndMin, s + t.estimatedMinutes);
      return { start: s, end: e };
    })
    .filter((iv) => iv.end > nowStartMin)
    .sort((a, b) => a.start - b.start);

  const findNextFreeSlot = (
    fromMin: number,
    durationMin: number
  ): number | null => {
    let cursor = fromMin;
    for (const busy of busyIntervals) {
      if (cursor + durationMin <= busy.start) {
        return cursor;
      }
      if (cursor < busy.end + bufferMinutes) {
        cursor = busy.end + bufferMinutes;
      }
    }
    if (cursor + durationMin <= dayEndMin) {
      return cursor;
    }
    return null;
  };

  let usedMinutes = 0;
  let cursorMinutes = nowStartMin;

  for (const { task } of scored) {
    const fitsBudget =
      usedMinutes + task.estimatedMinutes <= args.remaining_available_minutes;
    const slotStart = fitsBudget
      ? findNextFreeSlot(cursorMinutes, task.estimatedMinutes)
      : null;

    if (fitsBudget && slotStart !== null) {
      const newStartTime = formatMinutesToTime(slotStart);
      const [updatedTask] = await db
        .update(tasks)
        .set({
          startTime: newStartTime,
          scheduledDate: targetDate,
          status: "pending",
        })
        .where(and(eq(tasks.id, task.id), eq(tasks.userId, ctx.userId)))
        .returning();

      if (updatedTask) keptForToday.push(updatedTask);
      usedMinutes += task.estimatedMinutes;
      cursorMinutes = slotStart + task.estimatedMinutes + bufferMinutes;
    } else {
      const [postponedTask] = await db
        .update(tasks)
        .set({
          scheduledDate: tomorrowDate,
          startTime: null,
          status: "postponed",
          postponeCount: sql`${tasks.postponeCount} + 1`,
        })
        .where(and(eq(tasks.id, task.id), eq(tasks.userId, ctx.userId)))
        .returning();

      if (postponedTask) movedToTomorrow.push(postponedTask);
    }
  }

  // Update today's daily_log with replan metadata if relevant
  if (
    args.deviation_reason ||
    args.energy_score !== undefined ||
    args.remaining_available_minutes >= 0
  ) {
    await handleSaveDailyLog(
      {
        date: targetDate,
        ...(args.energy_score !== undefined
          ? { energy_score: args.energy_score }
          : {}),
        available_minutes: args.remaining_available_minutes,
        ...(args.deviation_reason
          ? { deviation_reason: args.deviation_reason }
          : {}),
      },
      ctx
    );
  }

  const fixedNote =
    fixedKeptTasks.length > 0
      ? ` (${toPersianDigits(fixedKeptTasks.length)} قرار ثابت حفظ شد)`
      : "";
  const summary = `بازچینی از ساعت ${formatPersianTime(currentTime)}: ${toPersianDigits(keptForToday.length)} کار انعطاف‌پذیر چیده شد (${toPersianDigits(usedMinutes)} دقیقه)${fixedNote}، ${toPersianDigits(movedToTomorrow.length)} کار به فردا منتقل شد${droppedTasks.length > 0 ? ` و ${toPersianDigits(droppedTasks.length)} کار حذف شد` : ""}.`;

  return {
    ok: true,
    data: {
      date: targetDate,
      replan_from: currentTime,
      effective_energy: effectiveEnergy,
      remaining_available_minutes: args.remaining_available_minutes,
      used_minutes: usedMinutes,
      fixed_kept: fixedKeptTasks,
      kept_for_today: keptForToday,
      moved_to_tomorrow: movedToTomorrow,
      dropped: droppedTasks,
    },
    changeSummary: summary,
  };
}

async function handleUpsertGoal(
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  const args = upsertGoalSchema.parse(rawArgs);

  if (args.target_date) {
    const today = getLocalDateString(ctx.timezone);
    if (args.target_date < today) {
      return {
        ok: false,
        error: "تاریخ هدف نمی‌تواند قبل از امروز باشد.",
      };
    }
  }

  const horizonLabelsFa: Record<
    "daily" | "weekly" | "monthly" | "yearly",
    string
  > = {
    daily: "روزانه",
    weekly: "هفتگی",
    monthly: "ماهانه",
    yearly: "سالانه",
  };

  // Validate parent_id belongs to the same user if provided
  let validParentId: string | null | undefined = args.parent_id;
  if (args.parent_id) {
    const [parentRow] = await db
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.id, args.parent_id), eq(goals.userId, ctx.userId)))
      .limit(1);
    if (!parentRow) {
      validParentId = null;
    }
  }

  if (args.id) {
    const [updatedGoal] = await db
      .update(goals)
      .set({
        title: args.title,
        category: args.category,
        priority: args.priority,
        whyItMatters: args.why_it_matters,
        ...(args.horizon ? { horizon: args.horizon } : {}),
        ...(validParentId !== undefined ? { parentId: validParentId } : {}),
        ...(args.target_date !== undefined
          ? { targetDate: args.target_date }
          : {}),
        ...(args.status ? { status: args.status } : {}),
      })
      .where(and(eq(goals.id, args.id), eq(goals.userId, ctx.userId)))
      .returning();

    if (!updatedGoal) {
      return { ok: false, error: "هدف مورد نظر برای ویرایش یافت نشد." };
    }

    return {
      ok: true,
      data: updatedGoal,
      changeSummary: `هدف ${horizonLabelsFa[updatedGoal.horizon]} «${updatedGoal.title}» به‌روزرسانی شد.`,
    };
  }

  const [createdGoal] = await db
    .insert(goals)
    .values({
      userId: ctx.userId,
      parentId: validParentId ?? null,
      horizon: args.horizon ?? "monthly",
      title: args.title,
      category: args.category,
      priority: args.priority,
      whyItMatters: args.why_it_matters,
      targetDate: args.target_date ?? null,
      status: args.status ?? "active",
    })
    .returning();

  return {
    ok: true,
    data: createdGoal,
    changeSummary: `هدف ${horizonLabelsFa[createdGoal.horizon]} جدید «${createdGoal.title}» ثبت شد.`,
  };
}

async function handleSaveDailyLog(
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  const args = saveDailyLogSchema.parse(rawArgs);
  const targetDate = args.date ?? getLocalDateString(ctx.timezone);

  const [existing] = await db
    .select()
    .from(dailyLogs)
    .where(
      and(eq(dailyLogs.userId, ctx.userId), eq(dailyLogs.date, targetDate))
    )
    .limit(1);

  if (existing) {
    const [updatedLog] = await db
      .update(dailyLogs)
      .set({
        ...(args.wake_up_time !== undefined
          ? { wakeUpTime: args.wake_up_time }
          : {}),
        ...(args.energy_score !== undefined
          ? { energyScore: args.energy_score }
          : {}),
        ...(args.available_minutes !== undefined
          ? { availableMinutes: args.available_minutes }
          : {}),
        ...(args.summary !== undefined ? { summary: args.summary } : {}),
        ...(args.deviation_reason !== undefined
          ? { deviationReason: args.deviation_reason }
          : {}),
      })
      .where(eq(dailyLogs.id, existing.id))
      .returning();

    return {
      ok: true,
      data: updatedLog,
      changeSummary: `لاگ روزانه (${formatJalaliShort(targetDate, ctx.timezone)}) به‌روزرسانی شد.`,
    };
  }

  const [createdLog] = await db
    .insert(dailyLogs)
    .values({
      userId: ctx.userId,
      date: targetDate,
      wakeUpTime: args.wake_up_time ?? null,
      energyScore: args.energy_score ?? 6,
      availableMinutes: args.available_minutes ?? 180,
      summary: args.summary ?? null,
      deviationReason: args.deviation_reason ?? null,
    })
    .returning();

  return {
    ok: true,
    data: createdLog,
    changeSummary: `لاگ روزانه (${formatJalaliShort(targetDate, ctx.timezone)}) ثبت شد.`,
  };
}

async function handleSaveMemoryNote(
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): Promise<ToolExecutionResult> {
  const args = saveMemoryNoteSchema.parse(rawArgs);

  const [note] = await db
    .insert(memoryNotes)
    .values({
      userId: ctx.userId,
      memoryType: args.memory_type,
      content: args.content,
      importance: args.importance,
    })
    .returning();

  return {
    ok: true,
    data: note,
    changeSummary: `نکته جدید در حافظه بلندمدت (${args.memory_type}) ذخیره شد.`,
  };
}
