import "server-only";
// Lays out a Statement as an A4 PDF in the portal's look (navy band, brass rule). Built-in Helvetica, no external files.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate, formatMonth } from "./dates";
import { formatAmount, formatPercent, type Dec } from "./money";
import type { Statement, StatementLine } from "./statement";

const NAVY = rgb(14 / 255, 31 / 255, 56 / 255);
const BRASS = rgb(168 / 255, 139 / 255, 87 / 255);
const INK = rgb(28 / 255, 27 / 255, 25 / 255);
const MUTED = rgb(119 / 255, 114 / 255, 106 / 255);
const RULE = rgb(226 / 255, 223 / 255, 216 / 255);
const W = 595.28;
const H = 841.89;
const M = 48; // page margin

const LABEL: Record<string, string> = {
  capital_in: "Capital paid in",
  capital_out: "Withdrawal",
  interest_payout: "Interest payout",
  reversal: "Correction",
};

/** Built-in fonts only cover Western European characters: anything else becomes "?" instead of failing. */
function safe(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text.replace(/−/g, "-")) {
    try { font.encodeText(ch); out += ch; } catch { out += "?"; }
  }
  return out;
}

function fit(font: PDFFont, text: string, size: number, width: number): string {
  let t = safe(font, text);
  if (font.widthOfTextAtSize(t, size) <= width) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1);
  return `${t}…`;
}

const signed = (d: Dec) => (d.isNegative() ? `-${formatAmount(d.abs())}` : formatAmount(d));

export async function statementPdf(s: Statement, opts: { clientName: string; reference: string; currency: string; issued: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Nexus capital account statement");
  doc.setProducer("Nexus");
  doc.setCreator("Nexus");
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];

  const text = (p: PDFPage, t: string, x: number, y: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; right?: boolean; width?: number } = {}) => {
    const font = o.font ?? reg;
    const size = o.size ?? 9;
    const str = o.width ? fit(font, t, size, o.width) : safe(font, t);
    const dx = o.right ? font.widthOfTextAtSize(str, size) : 0;
    p.drawText(str, { x: x - dx, y, size, font, color: o.color ?? INK });
  };

  const newPage = (first: boolean) => {
    const p = doc.addPage([W, H]);
    pages.push(p);
    const band = first ? 78 : 44;
    p.drawRectangle({ x: 0, y: H - band, width: W, height: band, color: NAVY });
    p.drawRectangle({ x: 0, y: H - band - 3, width: W, height: 3, color: BRASS });
    p.drawText("N E X U S", { x: M, y: H - (first ? 42 : 28), size: first ? 16 : 11, font: bold, color: rgb(1, 1, 1) });
    if (first) p.drawRectangle({ x: M, y: H - 50, width: 24, height: 1, color: BRASS });
    text(p, "Capital account statement", W - M, H - (first ? 42 : 28), { size: first ? 11 : 9, color: rgb(1, 1, 1), right: true });
    return p;
  };

  // ---- First page: who, period, summary ----
  let p = newPage(true);
  let y = H - 120;
  text(p, opts.clientName, M, y, { size: 16, font: bold, width: W - 2 * M });
  y -= 20;
  text(p, `Period ${formatDate(s.from)} to ${formatDate(s.to)}  ·  Currency ${opts.currency}  ·  Issued ${formatDate(opts.issued)}  ·  Account ref. ${opts.reference}`, M, y, { color: MUTED });
  y -= 30;

  const r = s.ret;
  const summary: [string, string][] = [
    [`Opening balance, ${formatDate(s.from)}`, signed(s.opening)],
    ["Capital paid in", formatAmount(s.paidIn)],
    ["Withdrawals", formatAmount(s.withdrawn)],
    [`Closing balance, ${formatDate(s.to)}`, signed(s.closing)],
  ];
  const summary2: [string, string][] = [
    ["Interest paid in the period", formatAmount(s.interestPaid)],
    ["Paid for months in the period", formatAmount(r.interestPaid)],
    ["Average capital", formatAmount(r.averageCapital)],
    [`Return for the period (${r.days} days)`, formatPercent(r.periodReturn)],
    ["Return, per annum", formatPercent(r.annualised, "p.a.")],
  ];
  const colW = (W - 2 * M - 24) / 2;
  const box = (items: [string, string][], x: number, title: string) => {
    let yy = y;
    text(p, title.toUpperCase(), x, yy, { size: 7.5, font: bold, color: MUTED });
    yy -= 6;
    p.drawRectangle({ x, y: yy, width: colW, height: 0.6, color: RULE });
    for (const [k, v] of items) {
      yy -= 16;
      text(p, k, x, yy, { width: colW - 80 });
      text(p, v, x + colW, yy, { right: true, font: bold });
      p.drawRectangle({ x, y: yy - 6, width: colW, height: 0.4, color: RULE });
    }
    return yy;
  };
  const end1 = box(summary, M, `Capital (${opts.currency})`);
  const end2 = box(summary2, M + colW + 24, `Interest and return (${opts.currency})`);
  y = Math.min(end1, end2) - 34;

  // ---- Entries table ----
  const cols = { date: M, type: M + 62, details: M + 150, amount: W - M - 128, balance: W - M };
  const header = (pg: PDFPage, yy: number) => {
    text(pg, "DATE", cols.date, yy, { size: 7.5, font: bold, color: MUTED });
    text(pg, "TYPE", cols.type, yy, { size: 7.5, font: bold, color: MUTED });
    text(pg, "DETAILS", cols.details, yy, { size: 7.5, font: bold, color: MUTED });
    text(pg, "AMOUNT", cols.amount, yy, { size: 7.5, font: bold, color: MUTED, right: true });
    text(pg, `CAPITAL BALANCE (${opts.currency})`, cols.balance, yy, { size: 7.5, font: bold, color: MUTED, right: true });
    pg.drawRectangle({ x: M, y: yy - 6, width: W - 2 * M, height: 0.8, color: rgb(204 / 255, 200 / 255, 191 / 255) });
    return yy - 20;
  };
  text(p, "ENTRIES IN THE PERIOD", M, y, { size: 7.5, font: bold, color: MUTED });
  y = header(p, y - 18);

  const details = (l: StatementLine) => {
    const r0 = l.row;
    const parts: string[] = [];
    if (r0.entry_type === "interest_payout" && r0.interest_month) parts.push(`For ${formatMonth(r0.interest_month)}`);
    if (r0.entry_type === "reversal") parts.push(`Cancels a ${LABEL[r0.effective_type]?.toLowerCase() ?? "entry"}`);
    if (r0.reversed_by_id) parts.push("Cancelled by a correction");
    if (r0.description) parts.push(r0.description);
    return parts.join(" · ");
  };

  if (s.lines.length === 0) {
    text(p, "No entries in this period.", M, y, { color: MUTED });
    y -= 16;
  }
  for (const l of s.lines) {
    if (y < M + 40) {
      p = newPage(false);
      y = header(p, H - 80);
    }
    const r0 = l.row;
    // Signed by its effect: a withdrawal is minus; a correction undoes its original (a cancelled withdrawal is plus).
    const effect = r0.effective_type === "interest_payout" ? l.interestEffect : l.capitalEffect;
    const amount = effect.isPositive() && r0.entry_type === "reversal" ? `+${formatAmount(effect)}` : signed(effect);
    const muted = !!r0.reversed_by_id;
    text(p, formatDate(r0.value_date), cols.date, y, { color: muted ? MUTED : INK });
    text(p, LABEL[r0.entry_type] ?? r0.entry_type, cols.type, y, { color: muted ? MUTED : INK });
    text(p, details(l), cols.details, y, { width: cols.amount - cols.details - 72, color: MUTED });
    text(p, amount, cols.amount, y, { right: true, color: muted ? MUTED : INK });
    text(p, signed(l.balanceAfter), cols.balance, y, { right: true });
    p.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 0.4, color: RULE });
    y -= 18;
  }

  // ---- Notes, then page footers ----
  if (y < M + 80) { p = newPage(false); y = H - 80; }
  y -= 14;
  for (const note of [
    "Capital balance = capital paid in minus withdrawals. Interest payouts do not change it.",
    "Entries are never edited or deleted: a mistake is cancelled by a correction, and both appear here.",
    "Return = interest paid for the months in the period ÷ average daily capital, then × 365 ÷ days for the yearly figure. Simple, not compounded.",
  ]) {
    text(p, note, M, y, { size: 7.5, color: MUTED, width: W - 2 * M });
    y -= 11;
  }
  pages.forEach((pg, i) => {
    pg.drawRectangle({ x: M, y: 34, width: W - 2 * M, height: 0.4, color: RULE });
    text(pg, `Nexus · Capital account statement · ${formatDate(s.from)} to ${formatDate(s.to)}`, M, 22, { size: 7.5, color: MUTED });
    text(pg, `Page ${i + 1} of ${pages.length}`, W - M, 22, { size: 7.5, color: MUTED, right: true });
  });
  return doc.save();
}
