import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { dailyLogs, db, memoryNotes } from "@/db";
import { getCurrentAuth } from "@/lib/auth";

const createMemorySchema = z.object({
  memoryType: z.enum(["pattern", "rule", "decision", "weekly_summary"]),
  content: z.string().min(3, "متن نکته حافظه خیلی کوتاه است"),
  importance: z.number().int().min(1).max(5),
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

    const [notes, logs] = await Promise.all([
      db
        .select()
        .from(memoryNotes)
        .where(eq(memoryNotes.userId, auth.userId))
        .orderBy(desc(memoryNotes.importance), desc(memoryNotes.createdAt)),
      db
        .select()
        .from(dailyLogs)
        .where(eq(dailyLogs.userId, auth.userId))
        .orderBy(desc(dailyLogs.date))
        .limit(14),
    ]);

    return NextResponse.json({
      memoryNotes: notes,
      dailyLogs: logs,
    });
  } catch (error) {
    console.error("[GET /api/memory] Error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت حافظه و لاگ‌های روزانه." },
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
    const parsed = createMemorySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات نکته حافظه نامعتبر است." },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(memoryNotes)
      .values({
        userId: auth.userId,
        memoryType: parsed.data.memoryType,
        content: parsed.data.content.trim(),
        importance: parsed.data.importance,
      })
      .returning();

    return NextResponse.json({ memoryNote: created }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/memory] Error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت نکته حافظه." },
      { status: 500 }
    );
  }
}
