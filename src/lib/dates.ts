// Dates: business dates are plain ISO dates (YYYY-MM-DD) with no timezone shift.
// "Now" and timestamps are shown in Gulf Standard Time (Asia/Dubai, UTC+4).
export const TIMEZONE = "Asia/Dubai";
export const TZ_LABEL = "GST";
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

/** Today's date in GST as YYYY-MM-DD. */
export function todayGST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Timestamp -> "15 Dec 2026, 14:05 GST". */
export function formatDateTime(ts: string | Date | null | undefined): string {
  if (!ts) return "—";
  const d = typeof ts === "string" ? new Date(ts) : ts;
  if (Number.isNaN(d.getTime())) return "—";
  const date = todayGST(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${formatDate(date)}, ${time} ${TZ_LABEL}`;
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
