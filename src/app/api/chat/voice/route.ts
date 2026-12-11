import { NextResponse } from "next/server";
import { z } from "zod";
import { chatMessages, db } from "@/db";
import { type ChatMessageInput, runPlannerAgent } from "@/lib/ai/agent";
import { getLocalDateString } from "@/lib/ai/tools";
import { transcribePersianAudio } from "@/lib/ai/voice";
import { getCurrentAuth } from "@/lib/auth";

const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB (fits safely within Vercel Hobby limit)

const historySchema = z.array(
  z.object({
    role: z.enum(["user", "assistant", "model"]),
    content: z.string().min(1),
  })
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

    const formData = await request.formData();
    const audioField = formData.get("audio");
    const historyField = formData.get("history");

    if (!(audioField instanceof File) || audioField.size === 0) {
      return NextResponse.json(
        { error: "فایل صوتی دریافت نشد." },
        { status: 400 }
      );
    }

    if (audioField.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          error:
            "حجم ویس زیاد است. لطفاً پیام صوتی کوتاه‌تر (زیر ۲ دقیقه) ضبط کنید.",
        },
        { status: 413 }
      );
    }

    let history: ChatMessageInput[] = [];
    if (typeof historyField === "string" && historyField.trim()) {
      try {
        const parsedHistory = historySchema.safeParse(JSON.parse(historyField));
        if (parsedHistory.success) {
          history = parsedHistory.data;
        }
      } catch {
        // Ignore malformed history JSON
      }
    }

    const arrayBuffer = await audioField.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);

    const transcript = await transcribePersianAudio({
      audioBuffer,
      mimeType: audioField.type || "audio/webm",
    });

    if (!transcript) {
      return NextResponse.json(
        {
          error:
            "صدایی در ویس تشخیص داده نشد. لطفاً دوباره نزدیک‌تر به میکروفون صحبت کنید.",
        },
        { status: 400 }
      );
    }

    const result = await runPlannerAgent({
      messages: [...history, { role: "user", content: transcript }],
      tenantId: auth.tenantId,
      userId: auth.userId,
    });

    const todayDate = getLocalDateString(auth.user.timezone || "Asia/Tehran");
    await db.insert(chatMessages).values([
      {
        userId: auth.userId,
        date: todayDate,
        role: "user",
        content: transcript,
        isVoice: true,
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

    return NextResponse.json({
      transcript,
      reply: result.reply,
      model: result.model,
      toolCalls: result.toolCalls,
      changes: result.changes,
    });
  } catch (error) {
    console.error("[POST /api/chat/voice] Error:", error);

    const message =
      error instanceof Error
        ? error.message
        : "خطای داخلی سرور هنگام پردازش ویس رخ داد.";

    const status = message.includes("GEMINI_API_KEY")
      ? 503
      : message.includes("شلوغ")
        ? 503
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
