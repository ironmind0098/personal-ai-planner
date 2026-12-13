"use client";

import { CalendarPlus, Check, Pin } from "lucide-react";
import { downloadIcsFile } from "@/lib/calendar-export";
import { formatPersianTime, toPersianDigits } from "@/lib/jalali";

export interface TimelineTask {
  id: string;
  title: string;
  goalTitle: string | null;
  scheduledDate: string;
  startTime: string | null;
  estimatedMinutes: number;
  energyLevel: "low" | "medium" | "high";
  isFixed?: boolean;
  status: "pending" | "done" | "postponed" | "dropped";
}

interface DayTimelineProps {
  tasks: TimelineTask[];
  isToday: boolean;
  currentTime: string; // HH:MM
  peakEnergyHours?: string[];
  busyTaskId: string | null;
  onMarkDone: (taskId: string) => void;
}

const START_HOUR = 7;
const END_HOUR = 23;
const HOUR_HEIGHT_PX = 56;

function parseMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return START_HOUR * 60;
  return h * 60 + m;
}

function parsePeakBands(ranges: string[]): Array<{ top: number; height: number }> {
  const minBound = START_HOUR * 60;
  const maxBound = END_HOUR * 60;
  const bands: Array<{ top: number; height: number }> = [];

  for (const r of ranges) {
    const [startStr, endStr] = r.split("-");
    if (!startStr || !endStr) continue;
    const s = Math.max(minBound, parseMin(startStr));
    const e = Math.min(maxBound, parseMin(endStr));
    if (e <= s) continue;
    bands.push({
      top: ((s - minBound) / 60) * HOUR_HEIGHT_PX,
      height: ((e - s) / 60) * HOUR_HEIGHT_PX,
    });
  }
  return bands;
}

export function DayTimeline({
  tasks,
  isToday,
  currentTime,
  peakEnergyHours = [],
  busyTaskId,
  onMarkDone,
}: DayTimelineProps) {
  const visibleTasks = tasks.filter((t) => t.status !== "dropped");
  const scheduled = visibleTasks.filter((t) => Boolean(t.startTime));
  const unscheduled = visibleTasks.filter((t) => !t.startTime);

  const totalHeight = (END_HOUR - START_HOUR + 1) * HOUR_HEIGHT_PX;
  const minBound = START_HOUR * 60;
  const maxBound = (END_HOUR + 1) * 60;

  const nowMin = parseMin(currentTime);
  const showNowLine = isToday && nowMin >= minBound && nowMin <= maxBound;
  const nowTopPx = ((nowMin - minBound) / 60) * HOUR_HEIGHT_PX;

  const peakBands = parsePeakBands(peakEnergyHours);

  return (
    <div className="space-y-3">
      {/* Unscheduled strip */}
      {unscheduled.length > 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-[11px] font-bold text-slate-500">
            بدون ساعت مشخص ({toPersianDigits(unscheduled.length)})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {unscheduled.map((t) => (
              <span
                key={t.id}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold ${
                  t.status === "done"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 line-through"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                {t.title} ({toPersianDigits(t.estimatedMinutes)}د)
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Hourly Calendar Grid */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="mb-2 flex items-center justify-between text-[10px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-100" />
            بازه اوج انرژی
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-indigo-500" />
            قرار ثابت
          </span>
        </div>

        <div className="relative" style={{ height: `${totalHeight}px` }}>
          {/* Peak energy background highlights */}
          {peakBands.map((band, idx) => (
            <div
              key={`peak-${idx}`}
              style={{ top: `${band.top}px`, height: `${band.height}px` }}
              className="pointer-events-none absolute right-12 left-0 rounded-lg bg-teal-50/70"
            />
          ))}

          {/* Hour grid lines */}
          {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, idx) => {
            const hour = START_HOUR + idx;
            const top = idx * HOUR_HEIGHT_PX;
            return (
              <div
                key={hour}
                style={{ top: `${top}px` }}
                className="pointer-events-none absolute right-0 left-0 flex items-start"
              >
                <span className="w-11 shrink-0 -translate-y-2 text-left text-[10px] font-semibold text-slate-400">
                  {toPersianDigits(`${String(hour).padStart(2, "0")}:00`)}
                </span>
                <div className="mr-1.5 flex-1 border-t border-slate-100" />
              </div>
            );
          })}

          {/* Current Time Red Line ("همین لحظه") */}
          {showNowLine ? (
            <div
              style={{ top: `${nowTopPx}px` }}
              className="pointer-events-none absolute right-11 left-0 z-20 flex items-center"
            >
              <span className="h-2.5 w-2.5 -translate-x-1 rounded-full bg-rose-500 shadow-xs" />
              <div className="h-0.5 flex-1 bg-rose-500" />
              <span className="mr-1 rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                {formatPersianTime(currentTime)}
              </span>
            </div>
          ) : null}

          {/* Scheduled Task Blocks */}
          {scheduled.map((task) => {
            const startM = parseMin(task.startTime!);
            const clampedStart = Math.max(minBound, Math.min(maxBound - 15, startM));
            const topPx = ((clampedStart - minBound) / 60) * HOUR_HEIGHT_PX;
            const rawHeight = (task.estimatedMinutes / 60) * HOUR_HEIGHT_PX;
            const heightPx = Math.max(40, Math.min(totalHeight - topPx, rawHeight));

            const isDone = task.status === "done";
            const blockStyle = isDone
              ? "border-emerald-200 bg-emerald-50/90 text-emerald-900"
              : task.isFixed
                ? "border-indigo-300 bg-indigo-50/95 text-indigo-950"
                : task.energyLevel === "high"
                  ? "border-rose-200 bg-rose-50/95 text-rose-950"
                  : task.energyLevel === "low"
                    ? "border-sky-200 bg-sky-50/95 text-sky-950"
                    : "border-teal-200 bg-teal-50/95 text-teal-950";

            return (
              <div
                key={task.id}
                style={{ top: `${topPx + 1}px`, height: `${heightPx - 2}px` }}
                className={`absolute right-12 left-1 z-10 flex items-start justify-between gap-1.5 overflow-hidden rounded-xl border px-2.5 py-1.5 shadow-2xs ${blockStyle}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    {task.isFixed ? (
                      <Pin className="h-3 w-3 shrink-0 text-indigo-600" />
                    ) : null}
                    <p
                      className={`truncate text-xs font-bold ${
                        isDone ? "line-through opacity-70" : ""
                      }`}
                    >
                      {task.title}
                    </p>
                  </div>
                  <p className="text-[10px] opacity-75">
                    {formatPersianTime(task.startTime)} •{" "}
                    {toPersianDigits(task.estimatedMinutes)} دقیقه
                    {task.goalTitle ? ` • ${task.goalTitle}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      downloadIcsFile([task], `task-${task.scheduledDate}.ics`)
                    }
                    aria-label="افزودن به تقویم گوشی"
                    title="افزودن به تقویم گوشی"
                    className="rounded-lg bg-white/80 p-1 text-slate-600 hover:bg-white hover:text-teal-700"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                  </button>
                  {!isDone ? (
                    <button
                      type="button"
                      disabled={busyTaskId === task.id}
                      onClick={() => onMarkDone(task.id)}
                      aria-label="انجام شد"
                      title="انجام شد"
                      className="rounded-lg bg-white/80 p-1 text-emerald-700 hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
