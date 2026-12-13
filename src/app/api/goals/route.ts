import { and, asc, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, goals, tasks } from "@/db";
import { getLocalDateString } from "@/lib/ai/tools";
import { getCurrentAuth } from "@/lib/auth";

const createGoalSchema = z.object({
  title: z.string().min(2, "عنوان هدف باید حداقل ۲ کاراکتر باشد"),
  category: z.string().min(1, "دسته‌بندی الزامی است"),
  horizon: z.enum(["daily", "weekly", "monthly", "yearly"]).default("monthly"),
  parentId: z.string().uuid().nullable().optional(),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  priority: z.number().int().min(1).max(5),
  whyItMatters: z.string().min(2, "چرایی هدف را بنویسید"),
  status: z.enum(["active", "paused", "completed"]).optional(),
});

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const [allGoals, allTasks] = await Promise.all([
      db
        .select()
        .from(goals)
        .where(eq(goals.userId, auth.userId))
        .orderBy(desc(goals.priority), desc(goals.createdAt)),
      db
        .select()
        .from(tasks)
        .where(eq(tasks.userId, auth.userId))
        .orderBy(desc(tasks.scheduledDate), asc(tasks.startTime)),
    ]);

    const goalById = new Map(allGoals.map((g) => [g.id, g]));
    const childrenCountMap = new Map<string, number>();
    for (const g of allGoals) {
      if (g.parentId) {
        childrenCountMap.set(
          g.parentId,
          (childrenCountMap.get(g.parentId) ?? 0) + 1
        );
      }
    }

    const tasksByGoal = new Map<string, Array<typeof tasks.$inferSelect>>();
    for (const task of allTasks) {
      if (!task.goalId) continue;
      const list = tasksByGoal.get(task.goalId) ?? [];
      list.push(task);
      tasksByGoal.set(task.goalId, list);
    }

    const enriched = allGoals.map((goal) => {
      const parent = goal.parentId ? goalById.get(goal.parentId) : undefined;
      return {
        ...goal,
        parentTitle: parent?.title ?? null,
        parentHorizon: parent?.horizon ?? null,
        childrenCount: childrenCountMap.get(goal.id) ?? 0,
        tasks: tasksByGoal.get(goal.id) ?? [],
      };
    });

    return NextResponse.json({ goals: enriched });
  } catch (error) {
    console.error("[GET /api/goals] Error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت لیست اهداف از دیتابیس." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const body: unknown = await request.json();
    const parsed = createGoalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "اطلاعات هدف نامعتبر است.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    if (parsed.data.targetDate) {
      const today = getLocalDateString(auth.user.timezone || "Asia/Tehran");
      if (parsed.data.targetDate < today) {
        return NextResponse.json(
          { error: "تاریخ هدف نمی‌تواند قبل از امروز باشد." },
          { status: 400 }
        );
      }
    }

    let validParentId: string | null = null;
    if (parsed.data.parentId) {
      const [parentRow] = await db
        .select({ id: goals.id })
        .from(goals)
        .where(
          and(
            eq(goals.id, parsed.data.parentId),
            eq(goals.userId, auth.userId)
          )
        )
        .limit(1);
      validParentId = parentRow?.id ?? null;
    }

    const [created] = await db
      .insert(goals)
      .values({
        userId: auth.userId,
        parentId: validParentId,
        horizon: parsed.data.horizon,
        targetDate: parsed.data.targetDate ?? null,
        title: parsed.data.title.trim(),
        category: parsed.data.category.trim(),
        priority: parsed.data.priority,
        whyItMatters: parsed.data.whyItMatters.trim(),
        status: parsed.data.status ?? "active",
      })
      .returning();

    return NextResponse.json(
      {
        goal: {
          ...created,
          parentTitle: null,
          parentHorizon: null,
          childrenCount: 0,
          tasks: [],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/goals] Error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت هدف جدید." },
      { status: 500 }
    );
  }
}
