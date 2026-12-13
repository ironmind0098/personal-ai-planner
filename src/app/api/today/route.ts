import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { chatMessages, dailyLogs, db, goals, tasks, tenants } from "@/db";
import { getLocalDateString, getLocalTimeString } from "@/lib/ai/tools";
import { getCurrentAuth } from "@/lib/auth";
import {
  getJalaliWeekdayIndex,
  gregorianIsoToJalali,
} from "@/lib/jalali";

const WEEKDAY_SHORT_FA = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

function shiftIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const { userId, tenantId, user } = auth;
    const { searchParams } = new URL(request.url);
    const requestedDate = searchParams.get("date");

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
    const tomorrowDate = shiftIsoDate(todayDate, 1);
    const currentTime = getLocalTimeString(timezone);

    const selectedDate =
      requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
        ? requestedDate
        : todayDate;

    // Build current Persian week (Saturday -> Friday) around todayDate
    const todayJ = gregorianIsoToJalali(todayDate);
    const todayWeekdayIdx = getJalaliWeekdayIndex(
      todayJ.jy,
      todayJ.jm,
      todayJ.jd
    ); // 0=Sat .. 6=Fri
    const weekStartIso = shiftIsoDate(todayDate, -todayWeekdayIdx);
    const weekEndIso = shiftIsoDate(weekStartIso, 6);

    // Ensure selectedDate is included in query range
    const rangeStart = selectedDate < weekStartIso ? selectedDate : weekStartIso;
    const rangeEnd = selectedDate > weekEndIso ? selectedDate : weekEndIso;

    const [activeGoals, rangeTasks, todayLogRows, todayChat] =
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
            and(
              eq(tasks.userId, userId),
              gte(tasks.scheduledDate, rangeStart),
              lte(tasks.scheduledDate, rangeEnd)
            )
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

    const enrich = (list: typeof rangeTasks) =>
      list.map((t) => ({
        ...t,
        goalTitle: t.goalId ? (goalMap.get(t.goalId) ?? null) : null,
      }));

    const selectedTasks = enrich(
      rangeTasks.filter((t) => t.scheduledDate === selectedDate)
    );
    const todayTasks = rangeTasks.filter((t) => t.scheduledDate === todayDate);

    // Build 7-day Persian week strip metadata
    const weekDays = Array.from({ length: 7 }).map((_, idx) => {
      const iso = shiftIsoDate(weekStartIso, idx);
      const j = gregorianIsoToJalali(iso);
      const dayTasks = rangeTasks.filter((t) => t.scheduledDate === iso);
      const pendingCount = dayTasks.filter(
        (t) => t.status === "pending" || t.status === "postponed"
      ).length;
      const doneCount = dayTasks.filter((t) => t.status === "done").length;
      const fixedCount = dayTasks.filter(
        (t) => t.isFixed && t.status !== "dropped"
      ).length;

      return {
        iso,
        weekdayShort: WEEKDAY_SHORT_FA[idx],
        jalaliDay: j.jd,
        isToday: iso === todayDate,
        pendingCount,
        doneCount,
        fixedCount,
      };
    });

    const plannedPendingMinutes = todayTasks
      .filter((t) => t.status === "pending")
      .reduce((acc, t) => acc + t.estimatedMinutes, 0);

    const doneMinutes = todayTasks
      .filter((t) => t.status === "done")
      .reduce((acc, t) => acc + t.estimatedMinutes, 0);

    const dailyLog = todayLogRows[0] ?? null;
    const totalAvailable = dailyLog?.availableMinutes ?? 240;
    const remainingFreeMinutes = Math.max(0, totalAvailable - doneMinutes);

    return NextResponse.json({
      date: todayDate,
      selectedDate,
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
      weekDays,
      tasks: selectedTasks,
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
