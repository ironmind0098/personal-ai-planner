import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, tenants, type UserPreferences, users } from "@/db";
import { getCurrentAuth } from "@/lib/auth";

const timeRegex = /^\d{2}:\d{2}$/;

const patchSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  preferences: z
    .object({
      peak_energy_hours: z.array(z.string().min(3)).optional(),
      strictness_level: z.enum(["gentle", "balanced", "firm"]).optional(),
      off_days: z.array(z.string()).optional(),
      reminders: z
        .object({
          enabled: z.boolean(),
          morning_time: z.string().regex(timeRegex),
          midday_time: z.string().regex(timeRegex),
          evening_time: z.string().regex(timeRegex),
        })
        .optional(),
    })
    .optional(),
  personaPrompt: z.string().trim().min(10).max(4000).optional(),
});

const DEFAULT_REMINDERS = {
  enabled: false,
  morning_time: "09:00",
  midday_time: "14:00",
  evening_time: "21:00",
};

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const [tenantRow] = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        personaPrompt: tenants.personaPrompt,
      })
      .from(tenants)
      .where(eq(tenants.id, auth.tenantId))
      .limit(1);

    const prefs: UserPreferences = {
      peak_energy_hours: auth.user.preferences?.peak_energy_hours ?? [
        "09:00-12:00",
      ],
      strictness_level: auth.user.preferences?.strictness_level ?? "balanced",
      off_days: auth.user.preferences?.off_days ?? ["friday"],
      reminders: auth.user.preferences?.reminders ?? DEFAULT_REMINDERS,
    };

    return NextResponse.json({
      user: {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
        timezone: auth.user.timezone,
        preferences: prefs,
      },
      tenant: tenantRow ?? null,
    });
  } catch (error) {
    console.error("[GET /api/settings] Error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت تنظیمات." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "لطفاً ابتدا وارد حساب کاربری خود شوید." },
        { status: 401 }
      );
    }

    const body: unknown = await request.json();
    const parsed = patchSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات تنظیمات نامعتبر است." },
        { status: 400 }
      );
    }

    const currentPrefs = auth.user.preferences ?? {
      peak_energy_hours: ["09:00-12:00"],
      strictness_level: "balanced" as const,
      off_days: ["friday"],
      reminders: DEFAULT_REMINDERS,
    };

    const nextPrefs: UserPreferences = {
      peak_energy_hours:
        parsed.data.preferences?.peak_energy_hours ??
        currentPrefs.peak_energy_hours,
      strictness_level:
        parsed.data.preferences?.strictness_level ??
        currentPrefs.strictness_level,
      off_days: parsed.data.preferences?.off_days ?? currentPrefs.off_days,
      reminders:
        parsed.data.preferences?.reminders ??
        currentPrefs.reminders ??
        DEFAULT_REMINDERS,
    };

    const [updatedUser] = await db
      .update(users)
      .set({
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.timezone ? { timezone: parsed.data.timezone } : {}),
        preferences: nextPrefs,
      })
      .where(eq(users.id, auth.userId))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        timezone: users.timezone,
        preferences: users.preferences,
      });

    if (parsed.data.personaPrompt) {
      await db
        .update(tenants)
        .set({ personaPrompt: parsed.data.personaPrompt })
        .where(eq(tenants.id, auth.tenantId));
    }

    return NextResponse.json({ user: updatedUser });
  } catch (error) {
    console.error("[PATCH /api/settings] Error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره تنظیمات." },
      { status: 500 }
    );
  }
}
