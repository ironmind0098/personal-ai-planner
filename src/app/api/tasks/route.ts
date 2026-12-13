import { NextResponse } from "next/server";
import { z } from "zod";
import { db, tasks } from "@/db";
import { getLocalDateString } from "@/lib/ai/tools";
import { getCurrentAuth } from "@/lib/auth";

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "عنوان کار را بنویسید").max(200),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/)
    .nullable()
    .optional(),
  estimatedMinutes: z.number().int().min(5).max(480).default(30),
  energyLevel: z.enum(["low", "medium", "high"]).default("medium"),
  isFixed: z.boolean().default(false),
  goalId: z.string().uuid().nullable().optional(),
});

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
    const parsed = createTaskSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات کار نامعتبر است." },
        { status: 400 }
      );
    }

    const today = getLocalDateString(auth.user.timezone || "Asia/Tehran");

    const [created] = await db
      .insert(tasks)
      .values({
        userId: auth.userId,
        goalId: parsed.data.goalId ?? null,
        title: parsed.data.title,
        scheduledDate: parsed.data.scheduledDate ?? today,
        startTime: parsed.data.startTime ?? null,
        estimatedMinutes: parsed.data.estimatedMinutes,
        energyLevel: parsed.data.energyLevel,
        isFixed: parsed.data.isFixed,
        status: "pending",
        postponeCount: 0,
      })
      .returning();

    return NextResponse.json({ task: created }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/tasks] Error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت کار جدید." },
      { status: 500 }
    );
  }
}
