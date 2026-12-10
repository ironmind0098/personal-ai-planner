import { NextResponse } from "next/server";
import { deleteCurrentSession } from "@/lib/auth";

export async function POST() {
  try {
    await deleteCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[POST /api/auth/logout] Error:", error);
    return NextResponse.json(
      { error: "خطا هنگام خروج از حساب." },
      { status: 500 }
    );
  }
}
