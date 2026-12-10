import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, memoryNotes } from "@/db";
import { getCurrentAuth } from "@/lib/auth";

const patchMemorySchema = z.object({
  memoryType: z
    .enum(["pattern", "rule", "decision", "weekly_summary"])
    .optional(),
  content: z.string().min(3).optional(),
  importance: z.number().int().min(1).max(5).optional(),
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
    const parsed = patchMemorySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات ویرایش حافظه نامعتبر است." },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(memoryNotes)
      .set({
        ...(parsed.data.memoryType !== undefined
          ? { memoryType: parsed.data.memoryType }
          : {}),
        ...(parsed.data.content !== undefined
          ? { content: parsed.data.content.trim() }
          : {}),
        ...(parsed.data.importance !== undefined
          ? { importance: parsed.data.importance }
          : {}),
      })
      .where(and(eq(memoryNotes.id, id), eq(memoryNotes.userId, auth.userId)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "نکته حافظه یافت نشد." }, { status: 404 });
    }

    return NextResponse.json({ memoryNote: updated });
  } catch (error) {
    console.error("[PATCH /api/memory/[id]] Error:", error);
    return NextResponse.json(
      { error: "خطا در ویرایش نکته حافظه." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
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

    const [deleted] = await db
      .delete(memoryNotes)
      .where(and(eq(memoryNotes.id, id), eq(memoryNotes.userId, auth.userId)))
      .returning({ id: memoryNotes.id });

    if (!deleted) {
      return NextResponse.json({ error: "نکته حافظه یافت نشد." }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted.id });
  } catch (error) {
    console.error("[DELETE /api/memory/[id]] Error:", error);
    return NextResponse.json(
      { error: "خطا در حذف نکته حافظه." },
      { status: 500 }
    );
  }
}
