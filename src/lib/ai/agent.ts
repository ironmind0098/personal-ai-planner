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
const MAX_TOOL_ROUNDS = 8;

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
  });

  const ai = getGenAIClient();
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  const contents: Content[] = params.messages.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }],
  }));

  const toolCalls: ExecutedToolCall[] = [];
  const changes: string[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        temperature: 0.4,
        tools: [{ functionDeclarations: agentToolDeclarations }],
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      const finalText =
        response.text?.trim() ||
        "درخواست شما بررسی شد، اما پاسخی از مدل دریافت نشد. لطفاً دوباره تلاش کنید.";

      return {
        reply: finalText,
        model,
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
    model,
    toolCalls,
    changes,
  };
}
