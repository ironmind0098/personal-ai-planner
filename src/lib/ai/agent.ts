import { type Content, GoogleGenAI, type Part } from "@google/genai";
import { and, eq } from "drizzle-orm";
import { db, tenants, users } from "@/db";
import { DEFAULT_TENANT_ID, DEFAULT_USER_ID } from "@/lib/defaults";
import { buildAgentSystemPrompt } from "./system-prompt";
import {
  type AgentContext,
  agentToolDeclarations,
  executeAgentTool,
  getLocalDateString,
  getLocalTimeString,
} from "./tools";

export interface ChatMessageInput {
  role: "user" | "assistant" | "model";
  content: string;
}

export interface ExecutedToolCall {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  changeSummary?: string;
  error?: string;
}

export interface AgentRunResult {
  reply: string;
  model: string;
  toolCalls: ExecutedToolCall[];
  changes: string[];
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash-lite",
];
const MAX_TOOL_ROUNDS = 8;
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

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "متغیر محیطی GEMINI_API_KEY تنظیم نشده است. لطفاً کلید Gemini API را در فایل .env قرار دهید."
    );
  }
  return new GoogleGenAI({ apiKey });
}

export async function runPlannerAgent(params: {
  messages: ChatMessageInput[];
  tenantId?: string;
  userId?: string;
}): Promise<AgentRunResult> {
  const tenantId = params.tenantId ?? DEFAULT_TENANT_ID;
  const userId = params.userId ?? DEFAULT_USER_ID;

  // Resolve tenant + user for multi-tenant isolation and persona prompt
  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.tenantId, tenantId)))
    .limit(1);

  if (!userRow) {
    throw new Error(
      "کاربر یا فضای کاری (Tenant) مورد نظر در دیتابیس یافت نشد. لطفاً ابتدا اسکریپت Seed را اجرا کنید."
    );
  }

  const [tenantRow] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  const timezone = userRow.timezone || "Asia/Tehran";
  const currentDate = getLocalDateString(timezone);
  const currentTime = getLocalTimeString(timezone);

  const agentCtx: AgentContext = {
    tenantId,
    userId,
    timezone,
  };

  const systemInstruction = buildAgentSystemPrompt({
    tenantName: tenantRow?.name,
    personaPrompt: tenantRow?.personaPrompt,
    userName: userRow.name,
    timezone,
    currentDate,
    currentTime,
    strictnessLevel: userRow.preferences?.strictness_level,
    peakEnergyHours: userRow.preferences?.peak_energy_hours,
    offDays: userRow.preferences?.off_days,
  });

  const ai = getGenAIClient();
  const preferredModel = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const candidateModels = Array.from(
    new Set([preferredModel, ...FALLBACK_GEMINI_MODELS])
  );
  let activeModel = preferredModel;

  const contents: Content[] = params.messages.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }],
  }));

  const toolCalls: ExecutedToolCall[] = [];
  const changes: string[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let response;
    let lastError: unknown = null;

    for (const candidateModel of candidateModels) {
      let succeeded = false;
      for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL; attempt++) {
        try {
          response = await ai.models.generateContent({
            model: candidateModel,
            contents,
            config: {
              systemInstruction,
              temperature: 0.4,
              tools: [{ functionDeclarations: agentToolDeclarations }],
            },
          });
          activeModel = candidateModel;
          succeeded = true;
          break;
        } catch (err) {
          lastError = err;
          const { transient, notFound } = isTransientOrModelError(err);
          if (notFound) {
            break; // Skip immediately to next fallback model
          }
          if (transient && attempt < MAX_RETRIES_PER_MODEL) {
            await sleep(700 * (attempt + 1));
            continue;
          }
          if (!transient) {
            throw err;
          }
        }
      }
      if (succeeded) break;
    }

    if (!response) {
      const { transient } = isTransientOrModelError(lastError);
      if (transient) {
        throw new Error(
          "سرورهای Gemini در این لحظه بسیار شلوغ هستند (503). لطفاً چند ثانیه صبر کن و دوباره پیام را ارسال کن."
        );
      }
      throw lastError instanceof Error
        ? lastError
        : new Error("خطا در دریافت پاسخ از مدل هوش مصنوعی.");
    }

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      const finalText =
        response.text?.trim() ||
        "درخواست شما بررسی شد، اما پاسخی از مدل دریافت نشد. لطفاً دوباره تلاش کنید.";

      return {
        reply: finalText,
        model: activeModel,
        toolCalls,
        changes,
      };
    }

    // Push model's function-call turn into conversation history
    if (candidateContent) {
      contents.push(candidateContent);
    } else {
      contents.push({
        role: "model",
        parts: functionCalls.map((fc) => ({
          functionCall: {
            name: fc.name ?? "",
            args: fc.args ?? {},
          },
        })),
      });
    }

    // Execute every requested tool call and return functionResponse parts
    const responseParts: Part[] = [];

    for (const fc of functionCalls) {
      const toolName = fc.name ?? "";
      const toolArgs = (fc.args ?? {}) as Record<string, unknown>;

      const result = await executeAgentTool(toolName, toolArgs, agentCtx);

      toolCalls.push({
        name: toolName,
        args: toolArgs,
        ok: result.ok,
        ...(result.changeSummary
          ? { changeSummary: result.changeSummary }
          : {}),
        ...(result.error ? { error: result.error } : {}),
      });

      if (result.ok && result.changeSummary) {
        changes.push(result.changeSummary);
      }

      responseParts.push({
        functionResponse: {
          name: toolName,
          response: result.ok
            ? { ok: true, result: result.data, summary: result.changeSummary }
            : { ok: false, error: result.error },
        },
      });
    }

    contents.push({
      role: "user",
      parts: responseParts,
    });
  }

  return {
    reply:
      "تعداد مراحل اجرای ابزارها به سقف مجاز رسید. تغییرات انجام‌شده ذخیره شدند؛ لطفاً پیام بعدی خود را ارسال کنید.",
    model: activeModel,
    toolCalls,
    changes,
  };
}
