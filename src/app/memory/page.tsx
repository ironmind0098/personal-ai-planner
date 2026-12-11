"use client";

import {
  AlertCircle,
  BatteryCharging,
  Brain,
  CalendarDays,
  Check,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  formatJalaliFull,
  formatJalaliShort,
  formatPersianTime,
  toPersianDigits,
} from "@/lib/jalali";

interface MemoryNoteItem {
  id: string;
  memoryType: "pattern" | "rule" | "decision" | "weekly_summary";
  content: string;
  importance: number;
  createdAt: string;
}

interface DailyLogItem {
  id: string;
  date: string;
  wakeUpTime: string | null;
  energyScore: number;
  availableMinutes: number;
  summary: string | null;
  deviationReason: string | null;
}

const memoryTypeLabels: Record<MemoryNoteItem["memoryType"], string> = {
  pattern: "الگوی رفتاری",
  rule: "قانون شخصی",
  decision: "تصمیم کلیدی",
  weekly_summary: "جمع‌بندی هفتگی",
};

const memoryTypeColors: Record<MemoryNoteItem["memoryType"], string> = {
  pattern: "bg-indigo-50 text-indigo-800",
  rule: "bg-teal-50 text-teal-800",
  decision: "bg-amber-50 text-amber-800",
  weekly_summary: "bg-purple-50 text-purple-800",
};

export default function MemoryPage() {
  const [notes, setNotes] = useState<MemoryNoteItem[]>([]);
  const [logs, setLogs] = useState<DailyLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"memory" | "logs">("memory");

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [newType, setNewType] =
    useState<MemoryNoteItem["memoryType"]>("pattern");
  const [newContent, setNewContent] = useState("");
  const [newImportance, setNewImportance] = useState(4);
  const [creating, setCreating] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] =
    useState<MemoryNoteItem["memoryType"]>("pattern");
  const [editContent, setEditContent] = useState("");
  const [editImportance, setEditImportance] = useState(3);
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchMemory = useCallback(async () => {
    try {
      const res = await fetch("/api/memory", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در دریافت حافظه");
        return;
      }
      setError(null);
      setNotes(data.memoryNotes ?? []);
      setLogs(data.dailyLogs ?? []);
    } catch {
      setError("امکان ارتباط با سرور وجود ندارد.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMemory();
  }, [fetchMemory]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memoryType: newType,
          content: newContent,
          importance: newImportance,
        }),
      });
      if (res.ok) {
        setNewContent("");
        setNewImportance(4);
        setShowCreate(false);
        await fetchMemory();
      }
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (note: MemoryNoteItem) => {
    setEditingId(note.id);
    setEditType(note.memoryType);
    setEditContent(note.content);
    setEditImportance(note.importance);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editContent.trim()) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/memory/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memoryType: editType,
          content: editContent,
          importance: editImportance,
        }),
      });
      if (res.ok) {
        setEditingId(null);
        await fetchMemory();
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/memory/${id}`, { method: "DELETE" });
    if (res.ok) {
      setNotes((prev) => prev.filter((n) => n.id !== id));
    }
  };

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 pt-4 pb-3 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-teal-700">
              حافظه لایه‌ای ایجنت
            </p>
            <h1 className="text-base font-extrabold text-slate-900">
              حافظه و الگوها
            </h1>
          </div>
          {tab === "memory" ? (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-teal-800 active:scale-95"
            >
              {showCreate ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  <span>بستن</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  <span>افزودن نکته</span>
                </>
              )}
            </button>
          ) : null}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTab("memory")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
              tab === "memory"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            <span>یادداشت‌های حافظه ({toPersianDigits(notes.length)})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("logs")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
              tab === "logs"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            <span>لاگ‌های روزانه ({toPersianDigits(logs.length)})</span>
          </button>
        </div>
      </header>

      <main className="space-y-4 px-4 pt-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
            <span>در حال دریافت حافظه...</span>
          </div>
        ) : tab === "memory" ? (
          <div className="space-y-3">
            {showCreate ? (
              <form
                onSubmit={handleCreateNote}
                className="space-y-3 rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
              >
                <h2 className="text-sm font-bold text-slate-900">
                  ثبت دستی نکته در حافظه بلندمدت
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      نوع حافظه
                    </label>
                    <select
                      value={newType}
                      onChange={(e) =>
                        setNewType(
                          e.target.value as MemoryNoteItem["memoryType"]
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      {(
                        Object.keys(memoryTypeLabels) as Array<
                          MemoryNoteItem["memoryType"]
                        >
                      ).map((key) => (
                        <option key={key} value={key}>
                          {memoryTypeLabels[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      اهمیت (۱ تا ۵)
                    </label>
                    <select
                      value={newImportance}
                      onChange={(e) => setNewImportance(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          اهمیت {n} از ۵
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    محتوای نکته
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="مثلاً: بعد از جلسات طولانی، ۳۰ دقیقه استراحت بدون صفحه‌نمایش نیاز دارم."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {creating ? "در حال ذخیره..." : "ذخیره در حافظه"}
                </button>
              </form>
            ) : null}

            {notes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <Brain className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  هنوز نکته‌ای در حافظه ثبت نشده است
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  در طول گفت‌وگو با دستیار، الگوها و قوانین پایدار شما اینجا
                  ذخیره می‌شوند.
                </p>
              </div>
            ) : (
              notes.map((note) => {
                const isEditing = editingId === note.id;
                return (
                  <article
                    key={note.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={editType}
                            onChange={(e) =>
                              setEditType(
                                e.target.value as MemoryNoteItem["memoryType"]
                              )
                            }
                            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                          >
                            {(
                              Object.keys(memoryTypeLabels) as Array<
                                MemoryNoteItem["memoryType"]
                              >
                            ).map((key) => (
                              <option key={key} value={key}>
                                {memoryTypeLabels[key]}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editImportance}
                            onChange={(e) =>
                              setEditImportance(Number(e.target.value))
                            }
                            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                اهمیت {n}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={3}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full rounded-xl border border-teal-300 bg-white px-3 py-2 text-xs focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void handleSaveEdit(note.id)}
                            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>ذخیره تغییرات</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${memoryTypeColors[note.memoryType]}`}
                            >
                              {memoryTypeLabels[note.memoryType]}
                            </span>
                            <span className="flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                              {toPersianDigits(note.importance)} از ۵
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {formatJalaliShort(new Date(note.createdAt))}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(note)}
                              aria-label="ویرایش نکته"
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(note.id)}
                              aria-label="حذف نکته"
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs leading-6 text-slate-700">
                          {note.content}
                        </p>
                      </>
                    )}
                  </article>
                );
              })
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {logs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <CalendarDays className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  هنوز لاگ روزانه‌ای ثبت نشده است
                </p>
              </div>
            ) : (
              logs.map((log) => (
                <article
                  key={log.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      {formatJalaliFull(log.date)}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <span className="flex items-center gap-1 rounded-lg bg-teal-50 px-2 py-0.5 text-teal-800">
                        <BatteryCharging className="h-3 w-3" />
                        انرژی {toPersianDigits(log.energyScore)}/۱۰
                      </span>
                      <span className="flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                        <Clock className="h-3 w-3" />
                        {toPersianDigits(log.availableMinutes)} دقیقه
                      </span>
                    </div>
                  </div>

                  {log.wakeUpTime ? (
                    <p className="mt-2 text-[11px] text-slate-500">
                      ساعت شروع / بیداری: {formatPersianTime(log.wakeUpTime)}
                    </p>
                  ) : null}

                  {log.summary ? (
                    <div className="mt-2.5 rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] font-bold text-slate-500">
                        خلاصه روز:
                      </p>
                      <p className="mt-0.5 text-xs leading-6 text-slate-700">
                        {log.summary}
                      </p>
                    </div>
                  ) : null}

                  {log.deviationReason ? (
                    <div className="mt-2 rounded-xl bg-amber-50/70 p-2.5">
                      <p className="text-[10px] font-bold text-amber-800">
                        علت تغییر / انحراف برنامه:
                      </p>
                      <p className="mt-0.5 text-xs leading-6 text-amber-950">
                        {log.deviationReason}
                      </p>
                    </div>
                  ) : null}
                </article>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
