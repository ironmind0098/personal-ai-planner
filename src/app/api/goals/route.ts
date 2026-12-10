import { asc, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, goals, tasks } from "@/db";
import { getCurrentAuth } from "@/lib/auth";

const createGoalSchema = z.object({
  title: z.string().min(2, "عنوان هدف باید حداقل ۲ کاراکتر باشد"),
  category: z.string().min(1, "دسته‌بندی الزامی است"),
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

    const tasksByGoal = new Map<string, Array<typeof tasks.$inferSelect>>();
    for (const task of allTasks) {
      if (!task.goalId) continue;
      const list = tasksByGoal.get(task.goalId) ?? [];
      list.push(task);
      tasksByGoal.set(task.goalId, list);
    }

    const enriched = allGoals.map((goal) => ({
      ...goal,
      tasks: tasksByGoal.get(goal.id) ?? [],
    }));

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

    const [created] = await db
      .insert(goals)
      .values({
        userId: auth.userId,
        title: parsed.data.title.trim(),
        category: parsed.data.category.trim(),
        priority: parsed.data.priority,
        whyItMatters: parsed.data.whyItMatters.trim(),
        status: parsed.data.status ?? "active",
      })
      .returning();

    return NextResponse.json({ goal: { ...created, tasks: [] } }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/goals] Error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت هدف جدید." },
      { status: 500 }
    );
  }
}
