import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, tenants, users } from "@/db";
import { createSession, hashPassword } from "@/lib/auth";
import { DEFAULT_PERSONA_PROMPT, DEFAULT_TENANT_ID } from "@/lib/defaults";

const registerSchema = z.object({
  name: z.string().trim().min(2, "نام باید حداقل ۲ کاراکتر باشد").max(80),
  email: z.string().trim().email("ایمیل واردشده معتبر نیست").toLowerCase(),
  password: z
    .string()
    .min(6, "رمز عبور باید حداقل ۶ کاراکتر باشد")
    .max(128),
  timezone: z.string().trim().optional(),
});

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      const firstError =
        Object.values(parsed.error.flatten().fieldErrors).flat()[0] ??
        "اطلاعات واردشده نامعتبر است.";
      return NextResponse.json({ error: firstError }, { status: 400 });
    }

    const { name, email, password, timezone } = parsed.data;

    // Ensure default tenant exists
    await db
      .insert(tenants)
      .values({
        id: DEFAULT_TENANT_ID,
        name: "فضای کاری شخصی (پیش‌فرض)",
        personaPrompt: DEFAULT_PERSONA_PROMPT,
        config: {
          default_language: "fa",
          direction: "rtl",
          brand_color: "#0f766e",
          coach_name: "همراه برنامه‌ریزی",
          features: {
            replan_from_now: true,
            weekly_summary: true,
          },
        },
      })
      .onConflictDoNothing({ target: tenants.id });

    // Check if email already registered in this tenant
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.tenantId, DEFAULT_TENANT_ID), eq(users.email, email))
      )
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "این ایمیل قبلاً ثبت‌نام شده است. لطفاً وارد شوید." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);

    const [createdUser] = await db
      .insert(users)
      .values({
        tenantId: DEFAULT_TENANT_ID,
        name,
        email,
        passwordHash,
        timezone: timezone || "Asia/Tehran",
        preferences: {
          peak_energy_hours: ["09:00-12:00", "16:30-18:30"],
          strictness_level: "balanced",
          off_days: ["friday"],
        },
      })
      .returning({
        id: users.id,
        tenantId: users.tenantId,
        name: users.name,
        email: users.email,
        timezone: users.timezone,
      });

    await createSession(createdUser.id, createdUser.tenantId);

    return NextResponse.json({ user: createdUser }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/auth/register] Error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت‌نام. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
