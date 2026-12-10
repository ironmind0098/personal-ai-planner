import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "وارد حساب کاربری نشده‌اید." },
        { status: 401 }
      );
    }
    return NextResponse.json({ user: auth.user });
  } catch (error) {
    console.error("[GET /api/auth/me] Error:", error);
    return NextResponse.json(
      { error: "خطا در بررسی وضعیت احراز هویت." },
      { status: 500 }
    );
  }
}
