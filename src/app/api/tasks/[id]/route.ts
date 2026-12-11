import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, tasks, users } from "@/db";
import { getLocalDateString } from "@/lib/ai/tools";
import { getCurrentAuth } from "@/lib/auth";

const patchTaskSchema = z.object({
  action: z.enum(["done", "pending", "postpone_tomorrow", "move_today", "drop"]),
});

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = patchTaskSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "عملیات نامعتبر است." },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.userId, auth.userId)))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "کار مورد نظر یافت نشد." }, { status: 404 });
    }

    const { action } = parsed.data;

    if (action === "done") {
      const [updated] = await db
        .update(tasks)
        .set({ status: "done" })
        .where(eq(tasks.id, id))
        .returning();
      return NextResponse.json({ task: updated });
    }

    if (action === "pending") {
      const [updated] = await db
        .update(tasks)
        .set({ status: "pending" })
        .where(eq(tasks.id, id))
        .returning();
      return NextResponse.json({ task: updated });
    }

    if (action === "drop") {
      const [updated] = await db
        .update(tasks)
        .set({ status: "dropped" })
        .where(eq(tasks.id, id))
        .returning();
      return NextResponse.json({ task: updated });
    }

    const today = getLocalDateString(auth.user.timezone || "Asia/Tehran");

    if (action === "move_today") {
      const [updated] = await db
        .update(tasks)
        .set({
          scheduledDate: today,
          status: "pending",
        })
        .where(eq(tasks.id, id))
        .returning();
      return NextResponse.json({ task: updated });
    }

    // postpone_tomorrow
    const tomorrow = addOneDay(today);

    const [updated] = await db
      .update(tasks)
      .set({
        scheduledDate: tomorrow,
        startTime: null,
        status: "postponed",
        postponeCount: sql`${tasks.postponeCount} + 1`,
      })
      .where(eq(tasks.id, id))
      .returning();

    return NextResponse.json({ task: updated });
  } catch (error) {
    console.error("[PATCH /api/tasks/[id]] Error:", error);
    return NextResponse.json(
      { error: "خطا در به‌روزرسانی وضعیت کار." },
      { status: 500 }
    );
  }
}
