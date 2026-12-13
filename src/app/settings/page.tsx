"use client";

import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  Loader2,
  Save,
  Sliders,
  Sparkles,
  User,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface ReminderSettings {
  enabled: boolean;
  morning_time: string;
  midday_time: string;
  evening_time: string;
}

const PEAK_HOUR_SLOTS = [
  { value: "06:00-09:00", label: "۶ تا ۹ صبح" },
  { value: "09:00-12:00", label: "۹ تا ۱۲ صبح" },
  { value: "12:00-15:00", label: "۱۲ تا ۱۵ ظهر" },
  { value: "15:00-18:00", label: "۱۵ تا ۱۸ عصر" },
  { value: "18:00-21:00", label: "۱۸ تا ۲۱ شب" },
  { value: "21:00-24:00", label: "۲۱ تا ۲۴ شب" },
];

const WEEK_DAYS = [
  { value: "saturday", label: "شنبه" },
  { value: "sunday", label: "یکشنبه" },
  { value: "monday", label: "دوشنبه" },
  { value: "tuesday", label: "سه‌شنبه" },
  { value: "wednesday", label: "چهارشنبه" },
  { value: "thursday", label: "پنجشنبه" },
  { value: "friday", label: "جمعه" },
];

const STRICTNESS_OPTIONS = [
  {
    value: "gentle" as const,
    title: "ملایم و حمایتی",
    desc: "کمترین فشار روانی، تمرکز بر قدم‌های کوچک",
  },
  {
    value: "balanced" as const,
    title: "متعادل (پیشنهادی)",
    desc: "همدل و واقع‌بین همراه با پیگیری منظم",
  },
  {
    value: "firm" as const,
    title: "جدی و قاطع",
    desc: "پیگیر و نتیجه‌گرا (همچنان بدون سرزنش)",
  },
];

export default function SettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [peakHours, setPeakHours] = useState<string[]>(["09:00-12:00"]);
  const [strictness, setStrictness] = useState<"gentle" | "balanced" | "firm">(
    "balanced"
  );
  const [offDays, setOffDays] = useState<string[]>(["friday"]);
  const [reminders, setReminders] = useState<ReminderSettings>({
    enabled: false,
    morning_time: "09:00",
    midday_time: "14:00",
    evening_time: "21:00",
  });
  const [personaPrompt, setPersonaPrompt] = useState("");
  const [showPersona, setShowPersona] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>("");
  const [isIosBrowserTab, setIsIosBrowserTab] = useState(false);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در دریافت تنظیمات");
        return;
      }
      setName(data.user?.name ?? "");
      setEmail(data.user?.email ?? "");
      setPeakHours(data.user?.preferences?.peak_energy_hours ?? ["09:00-12:00"]);
      setStrictness(data.user?.preferences?.strictness_level ?? "balanced");
      setOffDays(data.user?.preferences?.off_days ?? ["friday"]);
      if (data.user?.preferences?.reminders) {
        setReminders(data.user.preferences.reminders);
      }
      setPersonaPrompt(data.tenant?.personaPrompt ?? "");
    } catch {
      setError("امکان ارتباط با سرور وجود ندارد.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void fetchSettings();
    if (typeof window !== "undefined") {
      const ua = navigator.userAgent || "";
      const isIos = /iPhone|iPad|iPod/i.test(ua);
      const isStandalone =
        window.matchMedia?.("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (isIos && !isStandalone) {
        setIsIosBrowserTab(true);
      }
      if ("Notification" in window) {
        setNotifStatus(Notification.permission);
      }
    }
  }, [fetchSettings]);

  const togglePeakHour = (slot: string) => {
    setPeakHours((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  };

  const toggleOffDay = (day: string) => {
    setOffDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleToggleReminders = async (enabled: boolean) => {
    if (enabled && isIosBrowserTab) {
      setError(
        "در آیفون، نوتیفیکیشن فقط پس از نصب روی صفحه اصلی (Safari ← دکمه Share ← Add to Home Screen) و باز کردن اپ از آیکون صفحه اصلی فعال می‌شود."
      );
      return;
    }
    if (enabled && typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        const perm = await Notification.requestPermission();
        setNotifStatus(perm);
        if (perm !== "granted") {
          setError(
            "اجازه نوتیفیکیشن در مرورگر داده نشد. لطفاً از تنظیمات مرورگر آن را فعال کنید."
          );
          return;
        }
      } else if (Notification.permission === "denied") {
        setError(
          "دسترسی نوتیفیکیشن قبلاً مسدود شده است. لطفاً از تنظیمات سایت در مرورگر آن را فعال کنید."
        );
        return;
      }
    }
    setError(null);
    setReminders((prev) => ({ ...prev, enabled }));
  };

  const handleTestNotification = async () => {
    if (isIosBrowserTab) {
      setError(
        "در آیفون، اپل نوتیفیکیشن را در تب مرورگر مسدود می‌کند. سایت را در Safari باز کن ← Share ← Add to Home Screen بزن، سپس از آیکون صفحه اصلی بازش کن و دوباره تست کن."
      );
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setError("مرورگر شما از نوتیفیکیشن پشتیبانی نمی‌کند.");
      return;
    }

    let perm = Notification.permission;
    if (perm === "default") {
      perm = await Notification.requestPermission();
      setNotifStatus(perm);
    }

    if (perm !== "granted") {
      setError("ابتدا اجازه نمایش نوتیفیکیشن را در مرورگر تایید کنید.");
      return;
    }

    const title = "همراه برنامه‌ریزی ✨";
    const options: NotificationOptions = {
      body: "یادآور هوشمند فعال است! هر روز در ساعت‌های انتخابی بهت سر می‌زنم.",
      icon: "/icons/icon-192.svg",
      dir: "rtl",
      lang: "fa",
    };

    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
      } else {
        new Notification(title, options);
      }
    } catch {
      new Notification(title, options);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          preferences: {
            peak_energy_hours:
              peakHours.length > 0 ? peakHours : ["09:00-12:00"],
            strictness_level: strictness,
            off_days: offDays,
            reminders,
          },
          ...(personaPrompt.trim().length >= 10
            ? { personaPrompt: personaPrompt.trim() }
            : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ذخیره تنظیمات");
        return;
      }

      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 pt-4 pb-3 backdrop-blur-md">
        <p className="text-[11px] font-medium text-teal-700">
          شخصی‌سازی دستیار
        </p>
        <h1 className="text-base font-extrabold text-slate-900">
          تنظیمات پروفایل و یادآورها
        </h1>
      </header>

      <main className="px-4 pt-4 pb-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
            <span>در حال بارگذاری تنظیمات...</span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            {error ? (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{error}</p>
              </div>
            ) : null}

            {savedNotice ? (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
                <Check className="h-4 w-4 shrink-0" />
                <span>تنظیمات با موفقیت ذخیره شد!</span>
              </div>
            ) : null}

            {/* Profile */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-slate-800">
                <User className="h-4 w-4 text-teal-700" />
                <h2 className="text-sm font-bold">پروفایل کاربری</h2>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  نام نمایشی
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
              {email ? (
                <p className="text-[11px] text-slate-400" dir="ltr">
                  {email}
                </p>
              ) : null}
            </section>

            {/* Peak Energy Hours */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-slate-800">
                <Sliders className="h-4 w-4 text-teal-700" />
                <h2 className="text-sm font-bold">ساعات اوج انرژی شما</h2>
              </div>
              <p className="text-[11px] text-slate-500">
                دستیار کارهای عمیق و پرانرژی را در این بازه‌ها می‌چیند.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {PEAK_HOUR_SLOTS.map((slot) => {
                  const selected = peakHours.includes(slot.value);
                  return (
                    <button
                      key={slot.value}
                      type="button"
                      onClick={() => togglePeakHour(slot.value)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        selected
                          ? "border-teal-600 bg-teal-50 text-teal-900"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Strictness Level */}
            <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="text-sm font-bold text-slate-800">
                میزان سخت‌گیری و پیگیری دستیار
              </h2>
              <div className="space-y-2">
                {STRICTNESS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStrictness(opt.value)}
                    className={`w-full rounded-xl border p-3 text-right transition ${
                      strictness === opt.value
                        ? "border-teal-600 bg-teal-50/80"
                        : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">
                      {opt.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {opt.desc}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* Off Days */}
            <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="text-sm font-bold text-slate-800">
                روزهای استراحت
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {WEEK_DAYS.map((day) => {
                  const selected = offDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleOffDay(day.value)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? "border-teal-600 bg-teal-700 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Automatic Reminders */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-800">
                  <Bell className="h-4 w-4 text-teal-700" />
                  <h2 className="text-sm font-bold">
                    یادآوری و چک‌این خودکار (PWA)
                  </h2>
                </div>
                <label className="relative inline-flex cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={reminders.enabled}
                    onChange={(e) =>
                      void handleToggleReminders(e.target.checked)
                    }
                    className="peer sr-only"
                  />
                  <div className="h-6 w-11 rounded-full bg-slate-200 transition peer-checked:bg-teal-700 after:absolute after:top-0.5 after:right-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:-translate-x-5" />
                </label>
              </div>

              <p className="text-[11px] leading-5 text-slate-500">
                در ساعت‌های زیر نوتیفیکیشن چک‌این صبح، پیگیری نیمروز و جمع‌بندی
                شب ارسال می‌شود.
                {notifStatus === "granted" ? " (مجوز مرورگر فعال است ✓)" : ""}
              </p>

              {isIosBrowserTab ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
                  <strong>نکته مخصوص آیفون:</strong> برای فعال شدن نوتیفیکیشن
                  روی iOS، سایت را در <strong>Safari</strong> باز کن ← دکمه{" "}
                  <strong>Share</strong> را بزن ←{" "}
                  <strong>Add to Home Screen</strong> را انتخاب کن و اپ را از
                  آیکون صفحه اصلی باز کن.
                </div>
              ) : null}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-600">
                    چک‌این صبح
                  </label>
                  <input
                    type="time"
                    value={reminders.morning_time}
                    onChange={(e) =>
                      setReminders((p) => ({
                        ...p,
                        morning_time: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-600">
                    پیگیری نیمروز
                  </label>
                  <input
                    type="time"
                    value={reminders.midday_time}
                    onChange={(e) =>
                      setReminders((p) => ({
                        ...p,
                        midday_time: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-600">
                    جمع‌بندی شب
                  </label>
                  <input
                    type="time"
                    value={reminders.evening_time}
                    onChange={(e) =>
                      setReminders((p) => ({
                        ...p,
                        evening_time: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleTestNotification()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>ارسال نوتیفیکیشن تست</span>
              </button>
            </section>

            {/* Persona Prompt (Coach / B2B2C Customization) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <button
                type="button"
                onClick={() => setShowPersona((v) => !v)}
                className="flex w-full items-center justify-between text-right"
              >
                <span className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Sparkles className="h-4 w-4 text-teal-700" />
                  <span>شخصیت و لحن دستیار (پرامپت مربی)</span>
                </span>
                <span className="text-xs font-semibold text-teal-700">
                  {showPersona ? "بستن" : "ویرایش"}
                </span>
              </button>
              {showPersona ? (
                <div className="mt-3">
                  <textarea
                    rows={5}
                    value={personaPrompt}
                    onChange={(e) => setPersonaPrompt(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-6 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              ) : null}
            </section>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.99] disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال ذخیره...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>ذخیره تنظیمات</span>
                </>
              )}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
