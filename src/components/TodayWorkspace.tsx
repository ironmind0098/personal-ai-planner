"use client";

import {
  AlertCircle,
  BatteryCharging,
  CalendarClock,
  Check,
  Clock,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_AGENT_GREETING } from "@/lib/defaults";
import {
  formatJalaliFull,
  formatPersianTime,
  toPersianDigits,
} from "@/lib/jalali";

interface TodayTask {
  id: string;
  title: string;
  goalId: string | null;
  goalTitle: string | null;
  scheduledDate: string;
  startTime: string | null;
  estimatedMinutes: number;
  energyLevel: "low" | "medium" | "high";
  status: "pending" | "done" | "postponed" | "dropped";
  postponeCount: number;
}

interface TodayData {
  date: string;
  currentTime: string;
  tenant: { id: string; name: string } | null;
  user: {
    id: string;
    name: string;
    timezone: string;
  };
  stats: {
    energyScore: number | null;
    availableMinutes: number | null;
    remainingFreeMinutes: number;
    plannedPendingMinutes: number;
    activeGoalsCount: number;
  };
  tasks: TodayTask[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  changes?: string[];
}

const energyLabels: Record<TodayTask["energyLevel"], string> = {
  low: "انرژی کم",
  medium: "انرژی متوسط",
  high: "انرژی بالا",
};

const energyColors: Record<TodayTask["energyLevel"], string> = {
  low: "bg-sky-50 text-sky-700",
  medium: "bg-amber-50 text-amber-800",
  high: "bg-rose-50 text-rose-700",
};

function formatMinutesFa(minutes: number): string {
  if (minutes <= 0) return "۰ دقیقه";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${toPersianDigits(mins)} دقیقه`;
  if (mins === 0) return `${toPersianDigits(hours)} ساعت`;
  return `${toPersianDigits(hours)} ساعت و ${toPersianDigits(mins)} دقیقه`;
}

export function TodayWorkspace() {
  const router = useRouter();
  const [today, setToday] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content: DEFAULT_AGENT_GREETING,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const chatSectionRef = useRef<HTMLElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const fetchToday = useCallback(async () => {
    try {
      const res = await fetch("/api/today", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setDbError(data.error || "خطا در دریافت اطلاعات امروز");
        return;
      }
      setDbError(null);
      setToday(data);
    } catch {
      setDbError("امکان برقراری ارتباط با سرور وجود ندارد.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  useEffect(() => {
    void fetchToday();
  }, [fetchToday]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleTaskAction = async (
    taskId: string,
    action: "done" | "postpone_tomorrow" | "pending"
  ) => {
    setBusyTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await fetchToday();
      }
    } finally {
      setBusyTaskId(null);
    }
  };

  const sendMessageToAgent = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setSending(true);

    try {
      const payloadMessages = nextMessages
        .filter((m) => m.id !== "welcome")
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payloadMessages }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              data.error ||
              "در ارتباط با دستیار خطایی رخ داد. لطفاً کلید GEMINI_API_KEY و اتصال دیتابیس را بررسی کنید.",
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            role: "assistant",
            content: data.reply,
            changes: Array.isArray(data.changes) ? data.changes : [],
          },
        ]);
        // Live refresh of today's tasks & status bar after every agent reply
        await fetchToday();
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: "خطای شبکه هنگام ارسال پیام به دستیار.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const triggerQuickPrompt = (promptText: string) => {
    chatSectionRef.current?.scrollIntoView({ behavior: "smooth" });
    void sendMessageToAgent(promptText);
  };

  const pendingTasks =
    today?.tasks.filter((t) => t.status === "pending") ?? [];
  const doneTasks = today?.tasks.filter((t) => t.status === "done") ?? [];

  return (
    <div className="flex flex-col">
      {/* Top Daily Status Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 pt-4 pb-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium text-teal-700">
              {today?.user?.name
                ? `سلام ${today.user.name} 👋`
                : (today?.tenant?.name ?? "فضای کاری شخصی")}
            </p>
            <h1 className="text-base font-extrabold text-slate-900">
              نمای امروز
            </h1>
            {today?.date ? (
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                {formatJalaliFull(today.date, today.user.timezone)}
                {today.currentTime
                  ? ` • ساعت ${formatPersianTime(today.currentTime)}`
                  : ""}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void fetchToday()}
              aria-label="به‌روزرسانی"
              className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:bg-slate-100 active:scale-95"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="خروج از حساب"
              title="خروج از حساب"
              className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Status Metrics */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="flex items-center gap-2 rounded-xl bg-teal-50/80 px-3 py-2">
            <BatteryCharging className="h-4 w-4 shrink-0 text-teal-700" />
            <div>
              <p className="text-[10px] text-teal-700">سطح انرژی امروز</p>
              <p className="text-xs font-bold text-teal-950">
                {today?.stats.energyScore != null
                  ? `${toPersianDigits(today.stats.energyScore)} از ۱۰`
                  : "ثبت نشده"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2">
            <Clock className="h-4 w-4 shrink-0 text-slate-700" />
            <div>
              <p className="text-[10px] text-slate-500">زمان آزاد باقی‌مانده</p>
              <p className="text-xs font-bold text-slate-900">
                {today
                  ? formatMinutesFa(today.stats.remainingFreeMinutes)
                  : "—"}
              </p>
            </div>
          </div>
        </div>

        {/* Quick Check-in Buttons */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              triggerQuickPrompt(
                "سلام! می‌خوام چک‌این صبح و شروع روزم رو انجام بدم."
              )
            }
            className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800 active:scale-[0.99] disabled:opacity-50"
          >
            <Sun className="h-3.5 w-3.5" />
            <span>شروع روز / چک‌این صبح</span>
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              triggerQuickPrompt(
                "پایان روز رسیده؛ بیا جمع‌بندی شبانه انجام بدیم، ببینیم امروز چطور پیش رفت و اگر نکته‌ای برای فردا یا حافظه هست ثبت کنیم."
              )
            }
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-50"
          >
            <Moon className="h-3.5 w-3.5 text-indigo-600" />
            <span>پایان روز / جمع‌بندی شب</span>
          </button>
        </div>
      </header>

      <main className="space-y-5 px-4 pt-4">
        {dbError ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-6 text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>{dbError}</p>
          </div>
        ) : null}

        {/* Today's Tasks Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">
              برنامه امروز
            </h2>
            <span className="text-xs text-slate-500">
              {toPersianDigits(pendingTasks.length)} باقی‌مانده •{" "}
              {toPersianDigits(doneTasks.length)} انجام‌شده
            </span>
          </div>

          {/* Replan Button */}
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              triggerQuickPrompt(
                "برنامه‌ام به هم خورد! لطفاً بدون سرزنش و از همین لحظه، بر اساس ساعت فعلی، زمان باقی‌مانده و انرژیم برنامه امروز رو سبک و واقعی دوباره بچین."
              )
            }
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs font-bold text-rose-800 transition hover:bg-rose-100/80 active:scale-[0.99] disabled:opacity-50"
          >
            <CalendarClock className="h-4 w-4" />
            <span>برنامه‌ام به هم خورد، دوباره بچین</span>
          </button>

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
              <span>در حال دریافت برنامه امروز...</span>
            </div>
          ) : pendingTasks.length === 0 && doneTasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
              <p className="text-sm font-semibold text-slate-700">
                هنوز کاری برای امروز ثبت نشده است
              </p>
              <p className="mt-1 text-xs text-slate-500">
                دکمه «شروع روز / چک‌این صبح» را بزنید تا دستیار بر اساس انرژی
                امروزتان برنامه بچیند.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingTasks.map((task) => {
                const isBusy = busyTaskId === task.id;
                return (
                  <article
                    key={task.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-bold text-slate-900">
                        {task.title}
                      </h3>
                      {task.goalTitle ? (
                        <p className="flex items-center gap-1 text-xs text-slate-500">
                          <Target className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                          <span>{task.goalTitle}</span>
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                      {task.startTime ? (
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                          ساعت {formatPersianTime(task.startTime)}
                        </span>
                      ) : null}
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                        {toPersianDigits(task.estimatedMinutes)} دقیقه
                      </span>
                      <span
                        className={`rounded-lg px-2 py-0.5 ${energyColors[task.energyLevel]}`}
                      >
                        {energyLabels[task.energyLevel]}
                      </span>
                      {task.postponeCount > 0 ? (
                        <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-amber-900">
                          {toPersianDigits(task.postponeCount)} بار تعویق
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTaskAction(task.id, "done")}
                        className="flex items-center justify-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 active:scale-[0.98] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>انجام شد ✓</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleTaskAction(task.id, "postpone_tomorrow")
                        }
                        className="flex items-center justify-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-200 active:scale-[0.98] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>انتقال به فردا ↻</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              {doneTasks.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <p className="px-1 text-xs font-semibold text-slate-500">
                    انجام‌شده‌های امروز ({toPersianDigits(doneTasks.length)})
                  </p>
                  {doneTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-600 line-through">
                          {task.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyTaskId === task.id}
                        onClick={() =>
                          void handleTaskAction(task.id, "pending")
                        }
                        className="shrink-0 text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        بازگردانی
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </section>

        {/* AI Assistant Chat Panel */}
        <section
          ref={chatSectionRef}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-l from-teal-700 to-teal-800 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal-200" />
              <h2 className="text-sm font-bold">گفت‌وگو با دستیار برنامه‌ریز</h2>
            </div>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px]">
              Gemini Flash
            </span>
          </div>

          <div className="max-h-80 space-y-3 overflow-y-auto bg-slate-50/70 p-3.5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-start" : "items-end"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-6 whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "rounded-tr-sm bg-teal-700 text-white"
                      : "rounded-tl-sm border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {msg.content}
                </div>

                {msg.changes && msg.changes.length > 0 ? (
                  <div className="mt-1.5 flex max-w-[88%] flex-wrap justify-end gap-1">
                    {msg.changes.map((change, idx) => (
                      <span
                        key={`${msg.id}-c-${idx}`}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800"
                      >
                        ✓ {change}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}

            {sending ? (
              <div className="flex justify-end">
                <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
                  <span>دستیار در حال بررسی و برنامه‌ریزی است...</span>
                </div>
              </div>
            ) : null}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessageToAgent(input);
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="پیامتان را بنویسید (مثلاً: ساعت ۱۰ بیدار شدم، ۳ ساعت وقت دارم...)"
              disabled={sending}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="ارسال پیام"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white transition hover:bg-teal-800 active:scale-95 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
