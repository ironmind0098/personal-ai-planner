export interface CalendarExportTask {
  id: string;
  title: string;
  scheduledDate: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM or HH:MM:SS
  estimatedMinutes: number;
  goalTitle?: string | null;
  isFixed?: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function buildIcsDateTime(dateIso: string, hhmm: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  return `${y}${pad2(m)}${pad2(d)}T${pad2(h)}${pad2(min)}00`;
}

function addMinutesToDateTime(
  dateIso: string,
  hhmm: string,
  addMinutes: number
): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  const totalMin = h * 60 + min + addMinutes;
  const clamped = Math.min(23 * 60 + 59, totalMin);
  const endH = Math.floor(clamped / 60);
  const endM = clamped % 60;
  return `${y}${pad2(m)}${pad2(d)}T${pad2(endH)}${pad2(endM)}00`;
}

export function buildIcsContent(
  items: CalendarExportTask[],
  timezone = "Asia/Tehran"
): string {
  const nowStamp =
    new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hamrah Planner//Personal AI Assistant//FA",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  for (const item of items) {
    const start = item.startTime ? item.startTime.slice(0, 5) : "09:00";
    const dtStart = buildIcsDateTime(item.scheduledDate, start);
    const dtEnd = addMinutesToDateTime(
      item.scheduledDate,
      start,
      item.estimatedMinutes
    );

    const descParts: string[] = [];
    if (item.isFixed) descParts.push("قرار ثابت (غیرقابل جابه‌جایی)");
    if (item.goalTitle) descParts.push(`هدف مرتبط: ${item.goalTitle}`);
    descParts.push("ثبت‌شده توسط دستیار هوشمند همراه برنامه‌ریزی");

    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}@hamrah-planner.app`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;TZID=${timezone}:${dtStart}`,
      `DTEND;TZID=${timezone}:${dtEnd}`,
      `SUMMARY:${escapeIcsText(item.title)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join(" | "))}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT10M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(item.title)}`,
      "END:VALARM",
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function downloadIcsFile(
  items: CalendarExportTask[],
  filename = "hamrah-plan.ics"
): void {
  if (items.length === 0) return;
  const content = buildIcsContent(items);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
