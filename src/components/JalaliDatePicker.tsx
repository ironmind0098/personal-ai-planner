"use client";

import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  formatJalaliFull,
  getJalaliMonthLength,
  getJalaliWeekdayIndex,
  gregorianIsoToJalali,
  JALALI_MONTH_NAMES,
  jalaliToGregorianIso,
  toPersianDigits,
} from "@/lib/jalali";

interface JalaliDatePickerProps {
  value: string; // YYYY-MM-DD (ISO) or ""
  onChange: (isoDate: string) => void;
  placeholder?: string;
  disablePast?: boolean;
}

const WEEKDAY_HEADERS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

function getTodayIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function JalaliDatePicker({
  value,
  onChange,
  placeholder = "انتخاب تاریخ شمسی (اختیاری)",
  disablePast = true,
}: JalaliDatePickerProps) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const todayJ = useMemo(() => gregorianIsoToJalali(todayIso), [todayIso]);

  const selectedJ = useMemo(
    () => (value ? gregorianIsoToJalali(value) : null),
    [value]
  );

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(selectedJ?.jy ?? todayJ.jy);
  const [viewMonth, setViewMonth] = useState(selectedJ?.jm ?? todayJ.jm);

  const daysInMonth = getJalaliMonthLength(viewYear, viewMonth);
  const firstWeekdayOffset = getJalaliWeekdayIndex(viewYear, viewMonth, 1);

  const isAtOrBeforeCurrentMonth =
    viewYear < todayJ.jy ||
    (viewYear === todayJ.jy && viewMonth <= todayJ.jm);

  const goPrevMonth = () => {
    if (disablePast && isAtOrBeforeCurrentMonth) return;
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDay = (day: number) => {
    const iso = jalaliToGregorianIso(viewYear, viewMonth, day);
    onChange(iso);
    setOpen(false);
  };

  const selectEndOfWeek = () => {
    const todayWeekday = getJalaliWeekdayIndex(todayJ.jy, todayJ.jm, todayJ.jd); // 0=Sat..6=Fri
    const daysUntilFriday = 6 - todayWeekday;
    const [y, m, d] = todayIso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + daysUntilFriday, 12, 0, 0));
    onChange(dt.toISOString().slice(0, 10));
    setOpen(false);
  };

  const selectEndOfMonth = () => {
    const lastDay = getJalaliMonthLength(todayJ.jy, todayJ.jm);
    onChange(jalaliToGregorianIso(todayJ.jy, todayJ.jm, lastDay));
    setOpen(false);
  };

  const selectEndOfYear = () => {
    const lastDay = getJalaliMonthLength(todayJ.jy, 12);
    onChange(jalaliToGregorianIso(todayJ.jy, 12, lastDay));
    setOpen(false);
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            if (!open && selectedJ) {
              setViewYear(selectedJ.jy);
              setViewMonth(selectedJ.jm);
            }
            setOpen((v) => !v);
          }}
          className="flex flex-1 items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-right text-xs transition hover:border-teal-500 focus:border-teal-600 focus:bg-white focus:outline-none"
        >
          <span
            className={
              value ? "font-semibold text-slate-900" : "text-slate-400"
            }
          >
            {value ? formatJalaliFull(value) : placeholder}
          </span>
          <Calendar className="h-4 w-4 shrink-0 text-teal-700" />
        </button>

        {value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="پاک کردن تاریخ"
            className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-2 rounded-2xl border border-teal-200 bg-white p-3 shadow-md">
          {/* Month / Year Header */}
          <div className="mb-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={goPrevMonth}
              disabled={disablePast && isAtOrBeforeCurrentMonth}
              aria-label="ماه قبل"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="text-xs font-extrabold text-slate-900">
              {JALALI_MONTH_NAMES[viewMonth - 1]} {toPersianDigits(viewYear)}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="ماه بعد"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-bold text-slate-400">
            {WEEKDAY_HEADERS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* Calendar Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: firstWeekdayOffset }).map((_, i) => (
              <div key={`empty-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const cellIso = jalaliToGregorianIso(viewYear, viewMonth, day);
              const isPast = disablePast && cellIso < todayIso;
              const isToday =
                viewYear === todayJ.jy &&
                viewMonth === todayJ.jm &&
                day === todayJ.jd;
              const isSelected =
                selectedJ !== null &&
                viewYear === selectedJ.jy &&
                viewMonth === selectedJ.jm &&
                day === selectedJ.jd;

              return (
                <button
                  key={day}
                  type="button"
                  disabled={isPast}
                  onClick={() => selectDay(day)}
                  className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-semibold transition ${
                    isPast
                      ? "cursor-not-allowed text-slate-300"
                      : isSelected
                        ? "bg-teal-700 font-bold text-white shadow-xs"
                        : isToday
                          ? "border border-teal-500 bg-teal-50 font-bold text-teal-800"
                          : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {toPersianDigits(day)}
                </button>
              );
            })}
          </div>

          {/* Quick Horizon Shortcuts */}
          <div className="mt-3 grid grid-cols-4 gap-1 border-t border-slate-100 pt-2.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => {
                onChange(todayIso);
                setOpen(false);
              }}
              className="rounded-lg bg-slate-100 py-1.5 text-slate-700 hover:bg-teal-50 hover:text-teal-800"
            >
              امروز
            </button>
            <button
              type="button"
              onClick={selectEndOfWeek}
              className="rounded-lg bg-slate-100 py-1.5 text-slate-700 hover:bg-teal-50 hover:text-teal-800"
            >
              پایان هفته
            </button>
            <button
              type="button"
              onClick={selectEndOfMonth}
              className="rounded-lg bg-slate-100 py-1.5 text-slate-700 hover:bg-teal-50 hover:text-teal-800"
            >
              پایان ماه
            </button>
            <button
              type="button"
              onClick={selectEndOfYear}
              className="rounded-lg bg-slate-100 py-1.5 text-slate-700 hover:bg-teal-50 hover:text-teal-800"
            >
              پایان سال
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
