// Dates: business dates are plain ISO dates (YYYY-MM-DD) with no timezone shift.
// "Now" and timestamps are shown in the timezone the admin configures (default Asia/Dubai, GST).
export const DEFAULT_TIMEZONE = "Asia/Dubai";

const KNOWN_LABELS: Record<string, string> = { "Asia/Dubai": "GST", "Asia/Singapore": "SGT", "Asia/Hong_Kong": "HKT" };

/** Short label for a timezone, e.g. "GST" for Asia/Dubai, otherwise the offset such as "GMT+8". */
export function tzLabel(tz: string, at: Date = new Date()): string {
  if (KNOWN_LABELS[tz]) return KNOWN_LABELS[tz];
  const part = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName");
  return part?.value ?? tz;
}

/** UTC offset of a timezone at a moment, e.g. "UTC+4". */
export function tzOffset(tz: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName");
  const v = (part?.value ?? "GMT").replace("GMT", "UTC");
  return v === "UTC" ? "UTC+0" : v;
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-15" -> "15 Dec 2026". */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = ISO.exec(iso.slice(0, 10));
  if (!m) return "—";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** "2026-11-01" or "2026-11" -> "Nov 2026". */
export function formatMonth(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, mo] = iso.split("-");
  return `${MONTHS[Number(mo) - 1]} ${y}`;
}

/** Today's date in the given timezone as YYYY-MM-DD. */
export function todayIn(tz: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Timestamp -> "15 Dec 2026, 14:05 GST". */
export function formatDateTime(ts: string | Date | null | undefined, tz: string): string {
  if (!ts) return "—";
  const d = typeof ts === "string" ? new Date(ts) : ts;
  if (Number.isNaN(d.getTime())) return "—";
  const date = todayIn(tz, d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${formatDate(date)}, ${time} ${tzLabel(tz, d)}`;
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Inclusive list of YYYY-MM months from `from` to `to`. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  const [ty, tm] = to.slice(0, 7).split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}
