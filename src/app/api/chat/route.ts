import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { chatMessages, db } from "@/db";
import { type ChatMessageInput, runPlannerAgent } from "@/lib/ai/agent";
import { getLocalDateString } from "@/lib/ai/tools";
import { getCurrentAuth } from "@/lib/auth";

const messageItemSchema = z.object({
  role: z.enum(["user", "assistant", "model"]),
  content: z.string().min(1, "متن پیام نمی‌تواند خالی باشد"),
});

const chatRequestSchema = z
  .object({
    messages: z.array(messageItemSchema).min(1).optional(),
    message: z.string().min(1).optional(),
    history: z.array(messageItemSchema).optional(),
  })
  .refine(
    (data) => Boolean(data.messages?.length) || Boolean(data.message?.trim()),
    {
      message: "باید حداقل یکی از فیلدهای message یا messages ارسال شود.",
    }
  );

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
    const parsed = chatRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "درخواست نامعتبر است.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { messages, message, history } = parsed.data;

    const normalizedMessages: ChatMessageInput[] = messages ?? [
      ...(history ?? []),
      { role: "user", content: message!.trim() },
    ];

    const latestUserMessage = [...normalizedMessages]
      .reverse()
      .find((m) => m.role === "user");

    const result = await runPlannerAgent({
      messages: normalizedMessages,
      tenantId: auth.tenantId,
      userId: auth.userId,
    });

    // Persist today's user + assistant messages in chat_messages
    const todayDate = getLocalDateString(auth.user.timezone || "Asia/Tehran");
    if (latestUserMessage) {
      await db.insert(chatMessages).values([
        {
          userId: auth.userId,
          date: todayDate,
          role: "user",
          content: latestUserMessage.content,
          isVoice: false,
          changes: [],
        },
        {
          userId: auth.userId,
          date: todayDate,
          role: "assistant",
          content: result.reply,
          isVoice: false,
          changes: result.changes,
        },
      ]);
    }

    return NextResponse.json({
      reply: result.reply,
      model: result.model,
      toolCalls: result.toolCalls,
      changes: result.changes,
    });
  } catch (error) {
    console.error("[POST /api/chat] Error:", error);

    const message =
      error instanceof Error
        ? error.message
        : "خطای داخلی سرور هنگام پردازش درخواست رخ داد.";

    const status = message.includes("GEMINI_API_KEY")
      ? 503
      : message.includes("شلوغ")
        ? 503
        : message.includes("یافت نشد")
          ? 404
          : 500;

    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const todayDate = getLocalDateString(auth.user.timezone || "Asia/Tehran");
    await db
      .delete(chatMessages)
      .where(
        and(
          eq(chatMessages.userId, auth.userId),
          eq(chatMessages.date, todayDate)
        )
      );

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[DELETE /api/chat] Error:", error);
    return NextResponse.json(
      { error: "خطا در پاک کردن گفت‌وگوی امروز." },
      { status: 500 }
    );
  }
}
