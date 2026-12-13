"use client";

import {
  AlertCircle,
  ArrowRight,
  BatteryCharging,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  List,
  Loader2,
  LogOut,
  Mic,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Sun,
  Target,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DayTimeline } from "@/components/DayTimeline";
import { downloadIcsFile } from "@/lib/calendar-export";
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
  isFixed?: boolean;
  status: "pending" | "done" | "postponed" | "dropped";
  postponeCount: number;
}

interface WeekDayItem {
  iso: string;
  weekdayShort: string;
  jalaliDay: number;
  isToday: boolean;
  pendingCount: number;
  doneCount: number;
  fixedCount: number;
}

interface TodayData {
  date: string;
  selectedDate: string;
  tomorrowDate: string;
  currentTime: string;
  tenant: { id: string; name: string } | null;
  user: {
    id: string;
    name: string;
    timezone: string;
    preferences?: {
      peak_energy_hours?: string[];
    };
  };
  stats: {
    energyScore: number | null;
    availableMinutes: number | null;
    remainingFreeMinutes: number;
    plannedPendingMinutes: number;
    activeGoalsCount: number;
  };
  activeGoals: Array<{ id: string; title: string }>;
  weekDays: WeekDayItem[];
  tasks: TodayTask[];
  chatMessages: ChatMessage[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  isVoice?: boolean;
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

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

function formatRecordingTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${toPersianDigits(m)}:${toPersianDigits(String(s).padStart(2, "0"))}`;
}

export function TodayWorkspace() {
  const router = useRouter();
  const [today, setToday] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "timeline">("list");

  // Quick manual add task state
  const [showAddTask, setShowAddTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskMinutes, setNewTaskMinutes] = useState(30);
  const [newTaskEnergy, setNewTaskEnergy] =
    useState<TodayTask["energyLevel"]>("medium");
  const [newTaskStartTime, setNewTaskStartTime] = useState("");
  const [newTaskGoalId, setNewTaskGoalId] = useState("");
  const [newTaskIsFixed, setNewTaskIsFixed] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content: DEFAULT_AGENT_GREETING,
    },
  ]);
  const [chatHydrated, setChatHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  // Voice recording & TTS state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null
  );
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const chatSectionRef = useRef<HTMLElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const handledQueryPromptRef = useRef(false);

  const fetchToday = useCallback(
    async (dateOverride?: string | null) => {
      try {
        const targetDate = dateOverride !== undefined ? dateOverride : selectedDate;
        const url = targetDate
          ? `/api/today?date=${encodeURIComponent(targetDate)}`
          : "/api/today";
        const res = await fetch(url, { cache: "no-store" });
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
        if (!selectedDate && data.selectedDate) {
          setSelectedDate(data.selectedDate);
        }
        if (
          !chatHydrated &&
          Array.isArray(data.chatMessages) &&
          data.chatMessages.length > 0
        ) {
          setMessages(data.chatMessages);
          setChatHydrated(true);
        } else if (!chatHydrated) {
          setChatHydrated(true);
        }
      } catch {
        setDbError("امکان برقراری ارتباط با سرور وجود ندارد.");
      } finally {
        setLoading(false);
      }
    },
    [chatHydrated, router, selectedDate]
  );

  const handleSelectWeekDay = (isoDate: string) => {
    setSelectedDate(isoDate);
    void fetchToday(isoDate);
  };

  const handleClearTodayChat = async () => {
    const res = await fetch("/api/chat", { method: "DELETE" });
    if (res.ok) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: DEFAULT_AGENT_GREETING,
        },
      ]);
    }
  };

  const handleQuickCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || creatingTask) return;
    setCreatingTask(true);
    try {
      const targetDate = selectedDate ?? today?.date;
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          scheduledDate: targetDate,
          startTime: newTaskStartTime.trim() || null,
          estimatedMinutes: newTaskMinutes,
          energyLevel: newTaskEnergy,
          isFixed: newTaskIsFixed,
          goalId: newTaskGoalId || null,
        }),
      });
      if (res.ok) {
        setNewTaskTitle("");
        setNewTaskStartTime("");
        setNewTaskMinutes(30);
        setNewTaskEnergy("medium");
        setNewTaskGoalId("");
        setNewTaskIsFixed(false);
        setShowAddTask(false);
        await fetchToday(targetDate);
      }
    } finally {
      setCreatingTask(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  useEffect(() => {
    void fetchToday();
  }, [fetchToday]);

  useEffect(() => {
    if (
      !chatHydrated ||
      handledQueryPromptRef.current ||
      typeof window === "undefined"
    ) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const promptParam = params.get("prompt");
    if (promptParam && promptParam.trim()) {
      handledQueryPromptRef.current = true;
      window.history.replaceState({}, "", "/");
      chatSectionRef.current?.scrollIntoView({ behavior: "smooth" });
      void sendMessageToAgent(promptParam.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatHydrated]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    const cache = ttsCacheRef.current;
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  const stopRecordingCleanup = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
  }, []);

  const sendVoiceBlobToAgent = useCallback(
    async (audioBlob: Blob, mimeType: string) => {
      if (audioBlob.size < 500) {
        setVoiceError("ویس خیلی کوتاه بود؛ لطفاً کمی بیشتر صحبت کنید.");
        return;
      }

      const tempUserId = `voice-user-${Date.now()}`;
      setVoiceError(null);
      setSending(true);
      setMessages((prev) => [
        ...prev,
        {
          id: tempUserId,
          role: "user",
          content: "در حال تبدیل ویس فارسی به متن...",
          isVoice: true,
        },
      ]);

      try {
        const historyPayload = messages
          .filter((m) => m.id !== "welcome")
          .map((m) => ({ role: m.role, content: m.content }));

        const ext = mimeType.includes("mp4")
          ? "m4a"
          : mimeType.includes("ogg")
            ? "ogg"
            : "webm";

        const formData = new FormData();
        formData.append(
          "audio",
          new File([audioBlob], `voice.${ext}`, { type: mimeType })
        );
        formData.append("history", JSON.stringify(historyPayload));

        const res = await fetch("/api/chat/voice", {
          method: "POST",
          body: formData,
        });

        const data = await res.json();

        if (!res.ok) {
          setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
          setVoiceError(
            data.error || "خطا در پردازش ویس. لطفاً دوباره تلاش کنید."
          );
          return;
        }

        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === tempUserId
              ? { ...m, content: data.transcript || "پیام صوتی" }
              : m
          ),
          {
            id: `ai-${Date.now()}`,
            role: "assistant",
            content: data.reply,
            changes: Array.isArray(data.changes) ? data.changes : [],
          },
        ]);

        await fetchToday();
      } catch {
        setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
        setVoiceError("خطای شبکه هنگام ارسال ویس.");
      } finally {
        setSending(false);
      }
    },
    [fetchToday, messages]
  );

  const startVoiceRecording = async () => {
    if (sending || isRecording) return;
    setVoiceError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError("مرورگر شما از ضبط صدا پشتیبانی نمی‌کند.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      const mimeType = pickSupportedAudioMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000,
      });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const chunks = [...audioChunksRef.current];
        const wasCancelled = cancelRecordingRef.current;
        stopRecordingCleanup();

        if (!wasCancelled && chunks.length > 0) {
          const blob = new Blob(chunks, { type: finalMime });
          void sendVoiceBlobToAgent(blob, finalMime);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);

      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 119) {
            recorder.stop();
            return 120;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      stopRecordingCleanup();
      setVoiceError(
        "دسترسی میکروفون داده نشد. لطفاً در تنظیمات مرورگر اجازه میکروفون را فعال کنید."
      );
    }
  };

  const stopAndSendVoice = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      cancelRecordingRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingCleanup();
    }
  };

  const stopAudioPlayback = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    setSpeakingMessageId(null);
  };

  const toggleSpeakMessage = async (msgId: string, text: string) => {
    if (speakingMessageId === msgId) {
      stopAudioPlayback();
      return;
    }

    stopAudioPlayback();
    setVoiceError(null);

    try {
      let audioUrl = ttsCacheRef.current.get(msgId);

      if (!audioUrl) {
        setLoadingTtsId(msgId);
        const res = await fetch("/api/chat/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setVoiceError(data.error || "خطا در ساخت صدای فارسی.");
          return;
        }

        const blob = await res.blob();
        audioUrl = URL.createObjectURL(blob);
        ttsCacheRef.current.set(msgId, audioUrl);
      }

      const audio = new Audio(audioUrl);
      audioPlayerRef.current = audio;
      setSpeakingMessageId(msgId);

      audio.onended = () => {
        setSpeakingMessageId(null);
        audioPlayerRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMessageId(null);
        audioPlayerRef.current = null;
        setVoiceError("خطا در پخش فایل صوتی.");
      };

      await audio.play();
    } catch {
      stopAudioPlayback();
      setVoiceError("امکان پخش صدا در مرورگر فراهم نشد.");
    } finally {
      setLoadingTtsId(null);
    }
  };

  const handleTaskAction = async (
    taskId: string,
    action: "done" | "postpone_tomorrow" | "move_today" | "pending"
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

  const isViewingToday =
    !selectedDate || !today?.date || selectedDate === today.date;

  const visiblePending =
    today?.tasks.filter(
      (t) => t.status === "pending" || t.status === "postponed"
    ) ?? [];
  const visibleDone = today?.tasks.filter((t) => t.status === "done") ?? [];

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

        {/* 7-Day Shamsi Week Strip + List/Timeline Switcher */}
        <section className="space-y-3">
          {/* Week Strip */}
          {today?.weekDays && today.weekDays.length > 0 ? (
            <div className="grid grid-cols-7 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
              {today.weekDays.map((day) => {
                const isSelected =
                  (selectedDate ?? today.date) === day.iso;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => handleSelectWeekDay(day.iso)}
                    className={`flex flex-col items-center rounded-xl py-1.5 transition ${
                      isSelected
                        ? "bg-teal-700 text-white shadow-xs"
                        : day.isToday
                          ? "bg-teal-50 text-teal-900"
                          : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <span className="text-[10px] font-medium opacity-80">
                      {day.weekdayShort}
                    </span>
                    <span className="mt-0.5 text-xs font-extrabold">
                      {toPersianDigits(day.jalaliDay)}
                    </span>
                    <span className="mt-1 flex items-center gap-0.5">
                      {day.pendingCount > 0 ? (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected ? "bg-amber-300" : "bg-teal-500"
                          }`}
                        />
                      ) : day.doneCount > 0 ? (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected ? "bg-emerald-300" : "bg-emerald-500"
                          }`}
                        />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-transparent" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            {/* List / Timeline Switcher */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  viewMode === "list"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>لیست</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("timeline")}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  viewMode === "timeline"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                <span>تایم‌لاین</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {visiblePending.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    downloadIcsFile(
                      visiblePending,
                      `hamrah-${selectedDate ?? today?.date ?? "plan"}.ics`
                    )
                  }
                  title="افزودن کل برنامه این روز به تقویم آیفون یا گوگل"
                  className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-teal-700" />
                  <span>تقویم</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setShowAddTask((v) => !v)}
                className="flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100 active:scale-95"
              >
                {showAddTask ? (
                  <>
                    <X className="h-3.5 w-3.5" />
                    <span>بستن</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>کار جدید</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {showAddTask ? (
            <form
              onSubmit={handleQuickCreateTask}
              className="space-y-2.5 rounded-2xl border border-teal-200 bg-white p-3.5 shadow-xs"
            >
              <p className="text-xs font-bold text-slate-800">
                افزودن سریع کار برای{" "}
                {selectedDate
                  ? formatJalaliFull(selectedDate)
                  : "امروز"}
              </p>
              <input
                type="text"
                required
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="عنوان کار یا قرار (مثلاً: جلسه با تیم ساعت ۱۴)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newTaskMinutes}
                  onChange={(e) => setNewTaskMinutes(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs"
                >
                  {[15, 30, 45, 60, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {toPersianDigits(m)} دقیقه
                    </option>
                  ))}
                </select>
                <select
                  value={newTaskEnergy}
                  onChange={(e) =>
                    setNewTaskEnergy(e.target.value as TodayTask["energyLevel"])
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs"
                >
                  <option value="low">انرژی کم</option>
                  <option value="medium">انرژی متوسط</option>
                  <option value="high">انرژی بالا</option>
                </select>
                <input
                  type="time"
                  value={newTaskStartTime}
                  onChange={(e) => setNewTaskStartTime(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs font-semibold text-indigo-900">
                <input
                  type="checkbox"
                  checked={newTaskIsFixed}
                  onChange={(e) => setNewTaskIsFixed(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
                <Pin className="h-3.5 w-3.5 text-indigo-600" />
                <span>قرار ثابت / جلسه (در بازچینی جابه‌جا نشود)</span>
              </label>
              {today?.activeGoals && today.activeGoals.length > 0 ? (
                <select
                  value={newTaskGoalId}
                  onChange={(e) => setNewTaskGoalId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                >
                  <option value="">بدون اتصال به هدف (اختیاری)</option>
                  {today.activeGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      هدف: {g.title}
                    </option>
                  ))}
                </select>
              ) : null}
              <button
                type="submit"
                disabled={creatingTask}
                className="w-full rounded-xl bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {creatingTask ? "در حال ثبت..." : "ذخیره کار"}
              </button>
            </form>
          ) : null}

          {/* Replan Button (only when viewing Today) */}
          {isViewingToday ? (
            <button
              type="button"
              disabled={sending}
              onClick={() =>
                triggerQuickPrompt(
                  "برنامه‌ام به هم خورد! لطفاً بدون سرزنش و از همین لحظه، بر اساس ساعت فعلی، زمان باقی‌مانده و انرژیم برنامه امروز رو سبک و واقعی دوباره بچین (قرارهای ثابت رو حفظ کن)."
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs font-bold text-rose-800 transition hover:bg-rose-100/80 active:scale-[0.99] disabled:opacity-50"
            >
              <CalendarClock className="h-4 w-4" />
              <span>برنامه‌ام به هم خورد، دوباره بچین</span>
            </button>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
              <span>در حال دریافت برنامه...</span>
            </div>
          ) : viewMode === "timeline" ? (
            <DayTimeline
              tasks={today?.tasks ?? []}
              isToday={isViewingToday}
              currentTime={today?.currentTime ?? "09:00"}
              peakEnergyHours={today?.user?.preferences?.peak_energy_hours}
              busyTaskId={busyTaskId}
              onMarkDone={(taskId) => void handleTaskAction(taskId, "done")}
            />
          ) : visiblePending.length === 0 && visibleDone.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
              <p className="text-sm font-semibold text-slate-700">
                هنوز کاری برای این روز ثبت نشده است
              </p>
              <p className="mt-1 text-xs text-slate-500">
                دکمه «کار جدید» را بزن یا با ویس به دستیار بگو برنامه‌ات را
                بچیند.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visiblePending.map((task) => {
                const isBusy = busyTaskId === task.id;
                return (
                  <article
                    key={task.id}
                    className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                      task.isFixed
                        ? "border-indigo-200/90"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {task.isFixed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                              <Pin className="h-3 w-3" />
                              قرار ثابت
                            </span>
                          ) : null}
                          <h3 className="text-sm font-bold text-slate-900">
                            {task.title}
                          </h3>
                        </div>
                        {task.goalTitle ? (
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <Target className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                            <span>{task.goalTitle}</span>
                          </p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          downloadIcsFile(
                            [task],
                            `task-${task.scheduledDate}.ics`
                          )
                        }
                        aria-label="افزودن به تقویم گوشی"
                        title="افزودن به تقویم آیفون یا گوگل"
                        className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-500 transition hover:bg-teal-50 hover:text-teal-700"
                      >
                        <CalendarPlus className="h-4 w-4" />
                      </button>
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
                      {isViewingToday ? (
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
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleTaskAction(task.id, "move_today")
                          }
                          className="flex items-center justify-center gap-1 rounded-xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 transition hover:bg-teal-100 active:scale-[0.98] disabled:opacity-50"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                          <span>انتقال به امروز</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}

              {visibleDone.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <p className="px-1 text-xs font-semibold text-slate-500">
                    انجام‌شده‌ها ({toPersianDigits(visibleDone.length)})
                  </p>
                  {visibleDone.map((task) => (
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
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px]">
                متن و ویس فارسی
              </span>
              {messages.some((m) => m.id !== "welcome") ? (
                <button
                  type="button"
                  onClick={() => void handleClearTodayChat()}
                  aria-label="پاک کردن گفت‌وگوی امروز"
                  title="پاک کردن گفت‌وگوی امروز"
                  className="rounded-lg p-1 text-teal-100 transition hover:bg-white/15 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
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
                  {msg.isVoice ? (
                    <span className="mb-1 flex items-center gap-1 text-[10px] text-teal-100">
                      <Mic className="h-3 w-3" />
                      <span>پیام صوتی</span>
                    </span>
                  ) : null}
                  <span>{msg.content}</span>
                  {msg.role === "assistant" && msg.id !== "welcome" ? (
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="button"
                        disabled={loadingTtsId === msg.id}
                        onClick={() => void toggleSpeakMessage(msg.id, msg.content)}
                        aria-label="پخش صوتی پاسخ به فارسی"
                        className="flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] text-slate-400 transition hover:bg-slate-100 hover:text-teal-700 disabled:opacity-60"
                      >
                        {loadingTtsId === msg.id ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin text-teal-700" />
                            <span className="text-teal-700">در حال ساخت صدا...</span>
                          </>
                        ) : speakingMessageId === msg.id ? (
                          <>
                            <VolumeX className="h-3 w-3 text-teal-700" />
                            <span className="text-teal-700">توقف صدا</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3" />
                            <span>شنیدن</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}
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

          {voiceError ? (
            <div className="flex items-center justify-between gap-2 border-t border-rose-100 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                aria-label="بستن خطا"
                className="text-rose-500 hover:text-rose-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {isRecording ? (
            <div className="flex items-center justify-between gap-2 border-t border-rose-200 bg-rose-50/70 p-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
                <span>در حال ضبط ویس...</span>
                <span className="rounded-lg bg-white px-2 py-0.5 text-[11px] text-rose-700">
                  {formatRecordingTimer(recordingSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={cancelVoiceRecording}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>لغو</span>
                </button>
                <button
                  type="button"
                  onClick={stopAndSendVoice}
                  className="flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 active:scale-95"
                >
                  <Square className="h-3 w-3 fill-white" />
                  <span>ارسال ویس</span>
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessageToAgent(input);
              }}
              className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
            >
              <button
                type="button"
                disabled={sending}
                onClick={() => void startVoiceRecording()}
                aria-label="ضبط پیام صوتی فارسی"
                title="ضبط ویس فارسی"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700 transition hover:bg-teal-100 active:scale-95 disabled:opacity-40"
              >
                <Mic className="h-4 w-4" />
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="بنویس یا دکمه میکروفون را بزن و صحبت کن..."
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
          )}
        </section>
      </main>
    </div>
  );
}
