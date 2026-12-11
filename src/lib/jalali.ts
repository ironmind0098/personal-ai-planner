const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

/**
 * Converts a YYYY-MM-DD Gregorian ISO date string into a midday UTC Date
 * so timezone offsets never shift the calendar day.
 */
function isoDateToStableDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

/**
 * Formats YYYY-MM-DD (or Date) as full Jalali date, e.g. "جمعه ۲۱ آذر ۱۴۰۵"
 */
export function formatJalaliFull(
  input: string | Date,
  timezone = "Asia/Tehran"
): string {
  const date = typeof input === "string" ? isoDateToStableDate(input) : input;
  const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(date);

  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const year = parts.find((p) => p.type === "year")?.value ?? "";

  return `${weekday} ${day} ${month} ${year}`.trim();
}

/**
 * Formats YYYY-MM-DD (or Date) as short Jalali date, e.g. "۱۴۰۵/۰۹/۲۱"
 */
export function formatJalaliShort(
  input: string | Date,
  timezone = "Asia/Tehran"
): string {
  const date = typeof input === "string" ? isoDateToStableDate(input) : input;
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Formats YYYY-MM-DD as day + month, e.g. "۲۱ آذر"
 */
export function formatJalaliDayMonth(
  input: string | Date,
  timezone = "Asia/Tehran"
): string {
  const date = typeof input === "string" ? isoDateToStableDate(input) : input;
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: timezone,
    day: "numeric",
    month: "long",
  }).format(date);
}

/**
 * Formats HH:MM or HH:MM:SS into Persian digits "HH:MM", e.g. "۱۷:۳۰"
 */
export function formatPersianTime(timeStr: string | null | undefined): string {
  if (!timeStr) return "";
  return toPersianDigits(timeStr.slice(0, 5));
}

export interface JalaliDayMapping {
  label: string;
  iso: string;
  jalaliFull: string;
  jalaliShort: string;
}

/**
 * Builds an accurate 7-day Jalali <-> ISO lookup table starting from todayIso
 * so the AI planner always converts Persian dates to exact PostgreSQL dates.
 */
export function getUpcomingJalaliDays(
  todayIso: string,
  daysCount = 7,
  timezone = "Asia/Tehran"
): JalaliDayMapping[] {
  const [y, m, d] = todayIso.split("-").map(Number);
  const relativeLabels = [
    "امروز",
    "فردا",
    "پس‌فردا",
    "۳ روز دیگر",
    "۴ روز دیگر",
    "۵ روز دیگر",
    "۶ روز دیگر",
  ];

  const result: JalaliDayMapping[] = [];
  for (let i = 0; i < daysCount; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i, 12, 0, 0));
    const iso = dt.toISOString().slice(0, 10);
    result.push({
      label: relativeLabels[i] ?? `${toPersianDigits(i)} روز دیگر`,
      iso,
      jalaliFull: formatJalaliFull(iso, timezone),
      jalaliShort: formatJalaliShort(iso, timezone),
    });
  }
  return result;
}
