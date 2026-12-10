import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users } from "@/db";
import { createSession, verifyPassword } from "@/lib/auth";
import { DEFAULT_TENANT_ID } from "@/lib/defaults";

const loginSchema = z.object({
  email: z.string().trim().email("ایمیل واردشده معتبر نیست").toLowerCase(),
  password: z.string().min(1, "رمز عبور را وارد کنید"),
});

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      const firstError =
        Object.values(parsed.error.flatten().fieldErrors).flat()[0] ??
        "ایمیل یا رمز عبور نامعتبر است.";
      return NextResponse.json({ error: firstError }, { status: 400 });
    }

    const { email, password } = parsed.data;

    const [userRow] = await db
      .select()
      .from(users)
      .where(
        and(eq(users.tenantId, DEFAULT_TENANT_ID), eq(users.email, email))
      )
      .limit(1);

    if (
      !userRow ||
      !userRow.passwordHash ||
      !verifyPassword(password, userRow.passwordHash)
    ) {
      return NextResponse.json(
        { error: "ایمیل یا رمز عبور اشتباه است." },
        { status: 401 }
      );
    }

    await createSession(userRow.id, userRow.tenantId);

    return NextResponse.json({
      user: {
        id: userRow.id,
        tenantId: userRow.tenantId,
        name: userRow.name,
        email: userRow.email,
        timezone: userRow.timezone,
      },
    });
  } catch (error) {
    console.error("[POST /api/auth/login] Error:", error);
    return NextResponse.json(
      { error: "خطا در ورود به حساب. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
