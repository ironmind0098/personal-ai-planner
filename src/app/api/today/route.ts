import { and, asc, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { chatMessages, dailyLogs, db, goals, tasks, tenants } from "@/db";
import { getLocalDateString, getLocalTimeString } from "@/lib/ai/tools";
import { getCurrentAuth } from "@/lib/auth";

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const { userId, tenantId, user } = auth;

    const [tenantRow] = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        config: tenants.config,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);

    const timezone = user.timezone || "Asia/Tehran";
    const todayDate = getLocalDateString(timezone);
    const tomorrowDate = addOneDay(todayDate);
    const currentTime = getLocalTimeString(timezone);

    const [activeGoals, todayTasks, tomorrowTasks, todayLogRows, todayChat] =
      await Promise.all([
        db
          .select()
          .from(goals)
          .where(and(eq(goals.userId, userId), eq(goals.status, "active")))
          .orderBy(desc(goals.priority), asc(goals.createdAt)),
        db
          .select()
          .from(tasks)
          .where(
            and(eq(tasks.userId, userId), eq(tasks.scheduledDate, todayDate))
          )
          .orderBy(asc(tasks.startTime), asc(tasks.createdAt)),
        db
          .select()
          .from(tasks)
          .where(
            and(eq(tasks.userId, userId), eq(tasks.scheduledDate, tomorrowDate))
          )
          .orderBy(asc(tasks.startTime), asc(tasks.createdAt)),
        db
          .select()
          .from(dailyLogs)
          .where(
            and(eq(dailyLogs.userId, userId), eq(dailyLogs.date, todayDate))
          )
          .limit(1),
        db
          .select()
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.userId, userId),
              eq(chatMessages.date, todayDate)
            )
          )
          .orderBy(asc(chatMessages.createdAt))
          .limit(60),
      ]);

    const goalMap = new Map(activeGoals.map((g) => [g.id, g.title]));

    const enrich = (list: typeof todayTasks) =>
      list.map((t) => ({
        ...t,
        goalTitle: t.goalId ? (goalMap.get(t.goalId) ?? null) : null,
      }));

    const enrichedTodayTasks = enrich(todayTasks);
    const enrichedTomorrowTasks = enrich(tomorrowTasks);

    const plannedPendingMinutes = enrichedTodayTasks
      .filter((t) => t.status === "pending")
      .reduce((acc, t) => acc + t.estimatedMinutes, 0);

    const doneMinutes = enrichedTodayTasks
      .filter((t) => t.status === "done")
      .reduce((acc, t) => acc + t.estimatedMinutes, 0);

    const dailyLog = todayLogRows[0] ?? null;
    const totalAvailable = dailyLog?.availableMinutes ?? 240;
    const remainingFreeMinutes = Math.max(0, totalAvailable - doneMinutes);

    return NextResponse.json({
      date: todayDate,
      tomorrowDate,
      currentTime,
      tenant: tenantRow ?? null,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone,
        preferences: user.preferences,
      },
      dailyLog,
      stats: {
        energyScore: dailyLog?.energyScore ?? null,
        availableMinutes: dailyLog?.availableMinutes ?? null,
        remainingFreeMinutes,
        plannedPendingMinutes,
        activeGoalsCount: activeGoals.length,
      },
      activeGoals: activeGoals.map((g) => ({ id: g.id, title: g.title })),
      tasks: enrichedTodayTasks,
      tomorrowTasks: enrichedTomorrowTasks,
      chatMessages: todayChat.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        isVoice: m.isVoice,
        changes: m.changes ?? [],
      })),
    });
  } catch (error) {
    console.error("[GET /api/today] Error:", error);
    return NextResponse.json(
      {
        error:
          "خطا در اتصال به دیتابیس. لطفاً از اجرای PostgreSQL و تنظیم DATABASE_URL مطمئن شوید.",
      },
      { status: 500 }
    );
  }
}
