import "dotenv/config";
import { eq } from "drizzle-orm";
import {
  DEFAULT_PERSONA_PROMPT,
  DEFAULT_TENANT_ID,
  DEFAULT_USER_ID,
} from "../lib/defaults";
import {
  dailyLogs,
  db,
  goals,
  memoryNotes,
  pool,
  tasks,
  tenants,
  users,
} from "./index";

async function seed() {
  console.log("شروع اجرای اسکریپت Seed برای دیتابیس...");

  // 1. Default Personal Tenant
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

  // 2. Default Personal User
  await db
    .insert(users)
    .values({
      id: DEFAULT_USER_ID,
      tenantId: DEFAULT_TENANT_ID,
      name: "کاربر پیش‌فرض",
      timezone: "Asia/Tehran",
      preferences: {
        peak_energy_hours: ["09:00-12:00", "16:30-18:30"],
        strictness_level: "balanced",
        off_days: ["friday"],
      },
    })
    .onConflictDoNothing({ target: users.id });

  // 3. Seed starter Goals, Tasks, DailyLog & MemoryNotes only if user has no goals yet
  const existingGoals = await db
    .select({ id: goals.id })
    .from(goals)
    .where(eq(goals.userId, DEFAULT_USER_ID))
    .limit(1);

  if (existingGoals.length === 0) {
    const today = new Date().toISOString().slice(0, 10);

    const [primaryGoal, healthGoal] = await db
      .insert(goals)
      .values([
        {
          userId: DEFAULT_USER_ID,
          title: "راه‌اندازی نسخه اول دستیار شخصی هوشمند",
          category: "کار و محصول",
          priority: 5,
          whyItMatters:
            "داشتن یک سیستم پیگیری واقعی که بدون استرس و سرزنش کمکم کند به اهدافم پایبند بمانم.",
          status: "active",
        },
        {
          userId: DEFAULT_USER_ID,
          title: "حفظ انرژی و تحرک روزانه",
          category: "سلامتی",
          priority: 4,
          whyItMatters:
            "انرژی بدنی پایدار مستقیم روی کیفیت تمرکز و تصمیم‌گیری‌های روزانه اثر می‌گذارد.",
          status: "active",
        },
      ])
      .returning({ id: goals.id });

    await db.insert(tasks).values([
      {
        userId: DEFAULT_USER_ID,
        goalId: primaryGoal.id,
        title: "تکمیل اسکیمای دیتابیس و تست اتصال PostgreSQL",
        scheduledDate: today,
        startTime: "10:00",
        estimatedMinutes: 60,
        energyLevel: "high",
        status: "pending",
        postponeCount: 0,
      },
      {
        userId: DEFAULT_USER_ID,
        goalId: healthGoal.id,
        title: "۳۰ دقیقه پیاده‌روی یا ورزش سبک عصرگاهی",
        scheduledDate: today,
        startTime: "17:30",
        estimatedMinutes: 30,
        energyLevel: "medium",
        status: "pending",
        postponeCount: 0,
      },
      {
        userId: DEFAULT_USER_ID,
        goalId: null,
        title: "مرور شبانه ۱۰ دقیقه‌ای و ثبت وضعیت امروز",
        scheduledDate: today,
        startTime: "21:30",
        estimatedMinutes: 10,
        energyLevel: "low",
        status: "pending",
        postponeCount: 0,
      },
    ]);

    await db
      .insert(dailyLogs)
      .values({
        userId: DEFAULT_USER_ID,
        date: today,
        wakeUpTime: "08:00",
        energyScore: 7,
        availableMinutes: 240,
        summary: "شروع اولیه برای تست سیستم برنامه‌ریزی شخصی.",
        deviationReason: null,
      })
      .onConflictDoNothing();

    await db.insert(memoryNotes).values([
      {
        userId: DEFAULT_USER_ID,
        memoryType: "pattern",
        content:
          "کارهای عمیق و فکری در بازه ۹ تا ۱۲ صبح بیشترین بازدهی و کمترین تعویق را دارند.",
        importance: 5,
      },
      {
        userId: DEFAULT_USER_ID,
        memoryType: "rule",
        content:
          "اگر روز با تأخیر شروع شد، به جای فشرده‌سازی همه کارها فقط یک کار کلیدی انتخاب شود.",
        importance: 5,
      },
    ]);

    console.log("داده‌های نمونه اولیه (اهداف، کارها، لاگ امروز و حافظه) ثبت شدند.");
  } else {
    console.log("داده‌های اولیه از قبل وجود دارند؛ فقط Tenant و User پیش‌فرض بررسی شدند.");
  }

  console.log("عملیات Seed با موفقیت به پایان رسید.");
  console.log(`Tenant ID: ${DEFAULT_TENANT_ID}`);
  console.log(`User ID:   ${DEFAULT_USER_ID}`);
}

seed()
  .catch((error) => {
    console.error("خطا در اجرای Seed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
