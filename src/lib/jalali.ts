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

// ============================================================================
// Accurate Jalali <-> Gregorian Calendar Math (for Shamsi Date Picker)
// ============================================================================

export const JALALI_MONTH_NAMES = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
] as const;

export function isJalaliLeapYear(jy: number): boolean {
  const breaks = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097,
    2192, 2262, 2324, 2394, 2456, 3178,
  ];
  let jp = breaks[0];
  let jump = 0;
  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    jp = jm;
  }
  let n = jy - jp;
  if (jump - n < 6) n = n - jump + Math.floor((jump + 4) / 33) * 33;
  let leap = (((n + 1) % 33) - 1) % 4;
  if (leap === -1) leap = 4;
  return leap === 0;
}

export function getJalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

function div(a: number, b: number): number {
  return ~~(a / b);
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return (
    g2d(r.gy, 3, r.march) +
    (jm - 1) * 31 -
    div(jm, 7) * (jm - 7) +
    jd -
    1
  );
}

function d2j(jdn: number): { jy: number; jm: number; jd: number } {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm: number;
  let jd: number;
  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = (k % 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = (k % 30) + 1;
  return { jy, jm, jd };
}

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const breaks = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097,
    2192, 2262, 2324, 2394, 2456, 3178,
  ];
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0];
  let jump = 0;

  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(jump % 33, 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div((n % 33) + 3, 4);
  if (jump % 33 === 4 && jump - n === 4) leapJ += 1;

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = (((n + 1) % 33) - 1) % 4;
  if (leap === -1) leap = 4;

  return { leap, gy, march };
}

function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * ((gm + 9) % 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(j % 1461, 4) * 5 + 308;
  const gd = div(i % 153, 5) + 1;
  const gm = (div(i, 153) % 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

export function gregorianIsoToJalali(iso: string): {
  jy: number;
  jm: number;
  jd: number;
} {
  const [gy, gm, gd] = iso.split("-").map(Number);
  if (!gy || !gm || !gd) {
    const now = new Date();
    return d2gToJ(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  return d2gToJ(gy, gm, gd);
}

function d2gToJ(gy: number, gm: number, gd: number) {
  return d2j(g2d(gy, gm, gd));
}

export function jalaliToGregorianIso(
  jy: number,
  jm: number,
  jd: number
): string {
  const { gy, gm, gd } = d2g(j2d(jy, jm, jd));
  return `${String(gy).padStart(4, "0")}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
}

/**
 * Returns 0 for Saturday (شنبه), 1 for Sunday, ..., 6 for Friday (جمعه)
 */
export function getJalaliWeekdayIndex(jy: number, jm: number, jd: number): number {
  const iso = jalaliToGregorianIso(jy, jm, jd);
  const [y, m, d] = iso.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 1) % 7; // 0=Sat..6=Fri
}

