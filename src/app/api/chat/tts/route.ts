import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAuth } from "@/lib/auth";

export const runtime = "nodejs";

const PERSIAN_FEMALE_VOICE = "fa-IR-DilaraNeural";

const ttsRequestSchema = z.object({
  text: z.string().trim().min(1, "متنی برای خواندن ارسال نشده است").max(3000),
});

function sanitizeTextForPersianTts(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/[&<>]/g, " ")
    .replace(/[•✓↻]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(request: Request) {
  let tts: MsEdgeTTS | null = null;
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const body: unknown = await request.json();
    const parsed = ttsRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "متن ارسالی نامعتبر است." },
        { status: 400 }
      );
    }

    const cleanText = sanitizeTextForPersianTts(parsed.data.text);
    if (!cleanText) {
      return NextResponse.json(
        { error: "متن قابل خواندنی یافت نشد." },
        { status: 400 }
      );
    }

    tts = new MsEdgeTTS({
      connectionTimeoutMs: 10000,
      synthesisTimeoutMs: 25000,
    });

    await tts.setMetadata(
      PERSIAN_FEMALE_VOICE,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );

    const { audioStream } = tts.toStream(cleanText);

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => resolve());
      audioStream.on("error", (err) => reject(err));
    });

    const audioBuffer = Buffer.concat(chunks);
    if (audioBuffer.length === 0) {
      return NextResponse.json(
        { error: "خطا در تولید فایل صوتی فارسی." },
        { status: 502 }
      );
    }

    return new Response(new Uint8Array(audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBuffer.length),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("[POST /api/chat/tts] Error:", error);
    return NextResponse.json(
      { error: "خطا در ساخت صدای فارسی. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  } finally {
    tts?.close();
  }
}
