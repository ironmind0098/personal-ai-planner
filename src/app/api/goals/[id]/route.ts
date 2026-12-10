import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, goals } from "@/db";
import { getCurrentAuth } from "@/lib/auth";

const patchGoalSchema = z.object({
  title: z.string().min(2).optional(),
  category: z.string().min(1).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  whyItMatters: z.string().min(2).optional(),
  status: z.enum(["active", "paused", "completed"]).optional(),
});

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
    const parsed = patchGoalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات ویرایش هدف نامعتبر است." },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(goals)
      .set({
        ...(parsed.data.title !== undefined
          ? { title: parsed.data.title.trim() }
          : {}),
        ...(parsed.data.category !== undefined
          ? { category: parsed.data.category.trim() }
          : {}),
        ...(parsed.data.priority !== undefined
          ? { priority: parsed.data.priority }
          : {}),
        ...(parsed.data.whyItMatters !== undefined
          ? { whyItMatters: parsed.data.whyItMatters.trim() }
          : {}),
        ...(parsed.data.status !== undefined
          ? { status: parsed.data.status }
          : {}),
      })
      .where(and(eq(goals.id, id), eq(goals.userId, auth.userId)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "هدف یافت نشد." }, { status: 404 });
    }

    return NextResponse.json({ goal: updated });
  } catch (error) {
    console.error("[PATCH /api/goals/[id]] Error:", error);
    return NextResponse.json(
      { error: "خطا در ویرایش هدف." },
      { status: 500 }
    );
  }
}
