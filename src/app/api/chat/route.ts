import { NextResponse } from "next/server";
import { z } from "zod";
import { type ChatMessageInput, runPlannerAgent } from "@/lib/ai/agent";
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
    tenantId: z.string().uuid().optional(),
    userId: z.string().uuid().optional(),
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

    const { messages, message, history, tenantId, userId } = parsed.data;

    const normalizedMessages: ChatMessageInput[] = messages ?? [
      ...(history ?? []),
      { role: "user", content: message!.trim() },
    ];

    const result = await runPlannerAgent({
      messages: normalizedMessages,
      tenantId: auth.tenantId,
      userId: auth.userId,
    });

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
      : message.includes("یافت نشد")
        ? 404
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
