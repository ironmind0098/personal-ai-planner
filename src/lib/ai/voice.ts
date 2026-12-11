import { GoogleGenAI } from "@google/genai";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash-lite",
];
const MAX_RETRIES_PER_MODEL = 2;

function isTransientOrModelError(err: unknown): {
  transient: boolean;
  notFound: boolean;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const transient =
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("high demand");
  const notFound = msg.includes("404") || msg.includes("NOT_FOUND");
  return { transient, notFound };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeAudioMimeType(rawMimeType: string): string {
  const base = rawMimeType.split(";")[0]?.trim().toLowerCase() || "audio/webm";
  if (
    base === "audio/webm" ||
    base === "audio/mp4" ||
    base === "audio/mpeg" ||
    base === "audio/ogg" ||
    base === "audio/wav" ||
    base === "audio/aac" ||
    base === "audio/flac"
  ) {
    return base;
  }
  if (base === "video/webm") return "audio/webm";
  if (base === "video/mp4") return "audio/mp4";
  return "audio/webm";
}

export async function transcribePersianAudio(params: {
  audioBuffer: Buffer;
  mimeType: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("متغیر محیطی GEMINI_API_KEY تنظیم نشده است.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const preferredModel = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const candidateModels = Array.from(
    new Set([preferredModel, ...FALLBACK_GEMINI_MODELS])
  );

  const normalizedMime = normalizeAudioMimeType(params.mimeType);
  const base64Audio = params.audioBuffer.toString("base64");

  let lastError: unknown = null;

  for (const candidateModel of candidateModels) {
    for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: normalizedMime,
                    data: base64Audio,
                  },
                },
                {
                  text: "این فایل صوتی را دقیقاً به متن فارسی روان پیاده‌سازی (تایپ) کن. فقط خود متن گفته شده توسط کاربر را برگردان؛ بدون توضیح اضافه، بدون ترجمه و بدون گیومه. اعداد و ساعت‌ها را دقیق حفظ کن. اگر صدایی شنیده نشد یا کاملاً نامفهوم بود، فقط عبارت خالی برگردان.",
                },
              ],
            },
          ],
          config: {
            temperature: 0.1,
          },
        });

        return response.text?.trim() ?? "";
      } catch (err) {
        lastError = err;
        const { transient, notFound } = isTransientOrModelError(err);
        if (notFound) break;
        if (transient && attempt < MAX_RETRIES_PER_MODEL) {
          await sleep(700 * (attempt + 1));
          continue;
        }
        if (!transient) throw err;
      }
    }
  }

  const { transient } = isTransientOrModelError(lastError);
  if (transient) {
    throw new Error(
      "سرورهای Gemini در این لحظه شلوغ هستند. لطفاً چند ثانیه صبر کن و دوباره ویس بفرست."
    );
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("خطا در تبدیل ویس به متن.");
}
