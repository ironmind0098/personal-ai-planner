"use client";

import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Flame,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  Target,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatJalaliDayMonth, toPersianDigits } from "@/lib/jalali";

interface LinkedTask {
  id: string;
  title: string;
  scheduledDate: string;
  estimatedMinutes: number;
  status: "pending" | "done" | "postponed" | "dropped";
}

interface GoalItem {
  id: string;
  title: string;
  category: string;
  priority: number;
  whyItMatters: string;
  status: "active" | "paused" | "completed";
  tasks: LinkedTask[];
}

const statusLabels: Record<GoalItem["status"], string> = {
  active: "فعال",
  paused: "متوقف",
  completed: "تکمیل‌شده",
};

const statusColors: Record<GoalItem["status"], string> = {
  active: "bg-teal-50 text-teal-800 border-teal-200",
  paused: "bg-amber-50 text-amber-800 border-amber-200",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export default function GoalsPage() {
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"active" | "paused" | "completed" | "all">("active");

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("کار و محصول");
  const [priority, setPriority] = useState(4);
  const [whyItMatters, setWhyItMatters] = useState("");

  const fetchGoals = useCallback(async () => {
    try {
      const res = await fetch("/api/goals", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در دریافت اهداف");
        return;
      }
      setError(null);
      setGoals(data.goals ?? []);
    } catch {
      setError("امکان ارتباط با سرور وجود ندارد.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGoals();
  }, [fetchGoals]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !whyItMatters.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          priority,
          whyItMatters,
          status: "active",
        }),
      });
      if (res.ok) {
        setTitle("");
        setWhyItMatters("");
        setPriority(4);
        setShowForm(false);
        await fetchGoals();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeStatus = async (
    goalId: string,
    status: GoalItem["status"]
  ) => {
    setBusyId(goalId);
    try {
      const res = await fetch(`/api/goals/${goalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await fetchGoals();
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredGoals =
    filter === "all" ? goals : goals.filter((g) => g.status === filter);

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 pt-4 pb-3 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-teal-700">
              قطب‌نمای برنامه‌ریزی
            </p>
            <h1 className="text-base font-extrabold text-slate-900">
              اهداف و چرایی آن‌ها
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-teal-800 active:scale-95"
          >
            {showForm ? (
              <>
                <X className="h-3.5 w-3.5" />
                <span>بستن</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                <span>هدف جدید</span>
              </>
            )}
          </button>
        </div>

        {/* Filter Pills */}
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
          {(["active", "paused", "completed", "all"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                filter === tab
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab === "all" ? "همه" : statusLabels[tab]}
            </button>
          ))}
        </div>
      </header>

      <main className="space-y-4 px-4 pt-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        ) : null}

        {/* New Goal Form */}
        {showForm ? (
          <form
            onSubmit={handleCreateGoal}
            className="space-y-3 rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
          >
            <h2 className="text-sm font-bold text-slate-900">
              ثبت هدف بلندمدت جدید
            </h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                عنوان هدف
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثلاً: انتشار نسخه اولیه محصول"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  دسته‌بندی
                </label>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  اولویت (۱ تا ۵)
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                >
                  {[5, 4, 3, 2, 1].map((p) => (
                    <option key={p} value={p}>
                      اولویت {p} از ۵
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                چرایی هدف (چرا این هدف برایت مهم است؟)
              </label>
              <textarea
                required
                rows={3}
                value={whyItMatters}
                onChange={(e) => setWhyItMatters(e.target.value)}
                placeholder="انگیزه اصلی‌ات را بنویس تا در روزهای کم‌انرژی یادآوری شود..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? "در حال ثبت..." : "ذخیره هدف"}
            </button>
          </form>
        ) : null}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
            <span>در حال بارگذاری اهداف...</span>
          </div>
        ) : filteredGoals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Target className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              هدفی در این دسته وجود ندارد
            </p>
            <p className="mt-1 text-xs text-slate-500">
              از دکمه «هدف جدید» بالا برای تعریف هدف و چرایی آن استفاده کنید.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredGoals.map((goal) => (
              <article
                key={goal.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusColors[goal.status]}`}
                      >
                        {statusLabels[goal.status]}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {goal.category}
                      </span>
                      <span className="flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                        <Flame className="h-3 w-3" />
                        اولویت {toPersianDigits(goal.priority)}
                      </span>
                    </div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {goal.title}
                    </h2>
                  </div>
                </div>

                {/* Why It Matters */}
                <div className="mt-3 rounded-xl bg-teal-50/60 p-3">
                  <p className="text-[10px] font-bold text-teal-800">
                    چرایی هدف:
                  </p>
                  <p className="mt-0.5 text-xs leading-6 text-slate-700">
                    {goal.whyItMatters}
                  </p>
                </div>

                {/* Linked Tasks */}
                <div className="mt-3 space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-600">
                    تسک‌های متصل ({toPersianDigits(goal.tasks.length)})
                  </p>
                  {goal.tasks.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      هنوز تسکی به این هدف متصل نشده است.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {goal.tasks.slice(0, 5).map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            {t.status === "done" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : (
                              <Circle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            )}
                            <span
                              className={`truncate ${
                                t.status === "done"
                                  ? "text-slate-400 line-through"
                                  : "text-slate-700"
                              }`}
                            >
                              {t.title}
                            </span>
                          </span>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {formatJalaliDayMonth(t.scheduledDate)} •{" "}
                            {toPersianDigits(t.estimatedMinutes)}د
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Status Actions */}
                <div className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3">
                  {goal.status !== "active" ? (
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      onClick={() => void handleChangeStatus(goal.id, "active")}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-teal-50 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>فعال‌سازی</span>
                    </button>
                  ) : null}
                  {goal.status !== "paused" ? (
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      onClick={() => void handleChangeStatus(goal.id, "paused")}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-50 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>توقف موقت</span>
                    </button>
                  ) : null}
                  {goal.status !== "completed" ? (
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      onClick={() =>
                        void handleChangeStatus(goal.id, "completed")
                      }
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-50 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>تکمیل شد</span>
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
