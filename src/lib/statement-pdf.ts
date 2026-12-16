import "server-only";
// Lays out a Statement as an A4 PDF in the portal's look (navy band, brass rule). Built-in Helvetica, no external files.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate, formatMonth } from "./dates";
import { formatAmount, formatPercent, type Dec } from "./money";
import { lineDetails, statementLabel, type Statement, type StatementRow } from "./statement";

const NAVY = rgb(14 / 255, 31 / 255, 56 / 255);
const BRASS = rgb(168 / 255, 139 / 255, 87 / 255);
const INK = rgb(28 / 255, 27 / 255, 25 / 255);
const MUTED = rgb(119 / 255, 114 / 255, 106 / 255);
const RULE = rgb(226 / 255, 223 / 255, 216 / 255);
const W = 595.28;
const H = 841.89;
const M = 48; // page margin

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

const signed = (d: Dec | null) => (d === null ? "-" : d.isNegative() ? `-${formatAmount(d.abs())}` : formatAmount(d));

export async function statementPdf(s: Statement, opts: { clientName: string; reference: string; currency: string; issued: string; ledger: StatementRow[] }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Nordstar Access capital account statement");
  doc.setProducer("Nordstar Access");
  doc.setCreator("Nordstar Access");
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
    // Wordmark as on the site: "NORDSTAR" bold and letter-spaced, a hairline divider, then "Access" in brass.
    const markSize = first ? 15 : 10.5;
    const baseY = H - (first ? 42 : 28);
    const mark = "N O R D S T A R";
    const markW = bold.widthOfTextAtSize(mark, markSize);
    p.drawText(mark, { x: M, y: baseY, size: markSize, font: bold, color: rgb(1, 1, 1) });
    const gap = markSize * 0.8;
    p.drawRectangle({ x: M + markW + gap, y: baseY - markSize * 0.15, width: 0.6, height: markSize * 1.05, color: rgb(0.45, 0.52, 0.62) });
    p.drawText("Access", { x: M + markW + gap * 2, y: baseY, size: markSize * 1.1, font: reg, color: rgb(214 / 255, 195 / 255, 155 / 255) });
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
    ["Deposits", formatAmount(s.paidIn)],
    ["Withdrawals", formatAmount(s.withdrawn)],
    ["Interest accrued", s.interestAccrued === null ? "-" : formatAmount(s.interestAccrued)],
    ["Interest paid out", formatAmount(s.interestPaid)],
    [`Closing balance, ${formatDate(s.to)}`, signed(s.closing)],
  ];
  const summary2: [string, string][] = [
    ["Capital (deposits - withdrawals)", signed(s.capitalClosing)],
    ["Interest not yet paid out", signed(s.interestUnpaid)],
    ...(s.interestSoFar
      ? [[`Interest for ${formatMonth(`${s.interestSoFar.month}-01`)} so far*`, signed(s.interestSoFar.amount)] as [string, string]]
      : []),
    [`Total return (${r.days} days)`, formatPercent(r.periodReturn)],
    ["Yearly return", formatPercent(r.annualised, "a year")],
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
  const end1 = box(summary, M, `Balance (${opts.currency})`);
  const end2 = box(summary2, M + colW + 24, `At the end of the period (${opts.currency})`);
  y = Math.min(end1, end2) - 34;

  // ---- Entries table: a bank statement, like the Transactions table on the pages ----
  const cols = { date: M, type: M + 58, details: M + 146, debit: W - M - 150, credit: W - M - 75, balance: W - M };
  const header = (pg: PDFPage, yy: number) => {
    const h = { size: 7.5, font: bold, color: MUTED };
    text(pg, "DATE", cols.date, yy, h);
    text(pg, "TYPE", cols.type, yy, h);
    text(pg, "DETAILS", cols.details, yy, h);
    text(pg, "DEBIT", cols.debit, yy, { ...h, right: true });
    text(pg, "CREDIT", cols.credit, yy, { ...h, right: true });
    text(pg, `BALANCE (${opts.currency})`, cols.balance, yy, { ...h, right: true });
    pg.drawRectangle({ x: M, y: yy - 6, width: W - 2 * M, height: 0.8, color: rgb(204 / 255, 200 / 255, 191 / 255) });
    return yy - 20;
  };
  text(p, "TRANSACTIONS IN THE PERIOD", M, y, { size: 7.5, font: bold, color: MUTED });
  y = header(p, y - 18);

  if (s.lines.length === 0) {
    text(p, "No transactions in this period.", M, y, { color: MUTED });
    y -= 16;
  }
  for (const l of s.lines) {
    if (y < M + 40) {
      p = newPage(false);
      y = header(p, H - 80);
    }
    const muted = !!l.row?.reversed_by_id;
    const c = muted ? MUTED : INK;
    text(p, formatDate(l.date), cols.date, y, { color: c });
    text(p, statementLabel(l.type), cols.type, y, { color: c, width: cols.details - cols.type - 6 });
    text(p, lineDetails(l, opts.ledger), cols.details, y, { width: cols.debit - cols.details - 62, color: MUTED });
    if (l.debit) text(p, formatAmount(l.debit), cols.debit, y, { right: true, color: c });
    if (l.credit || l.unmeasured) text(p, l.credit ? formatAmount(l.credit) : "-", cols.credit, y, { right: true, color: c });
    if (muted) for (const [x, amt] of [[cols.debit, l.debit], [cols.credit, l.credit]] as const) {
      if (!amt) continue;
      const w = reg.widthOfTextAtSize(formatAmount(amt), 9);
      p.drawRectangle({ x: x - w, y: y + 3, width: w, height: 0.6, color: MUTED }); // struck through, as on the pages
    }
    text(p, signed(l.balanceAfter), cols.balance, y, { right: true, font: bold });
    p.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 0.4, color: RULE });
    y -= 18;
  }

  // ---- Notes, then page footers ----
  if (y < M + 80) { p = newPage(false); y = H - 80; }
  y -= 14;
  for (const note of [
    "Balance = deposits - withdrawals + interest accrued - interest paid out (capital plus interest not yet paid out).",
    "Interest is worked out daily and added to the balance at the end of each month (one line per month).",
    ...(s.interestSoFar ? [`* Interest for ${formatMonth(`${s.interestSoFar.month}-01`)} to ${formatDate(s.interestSoFar.to)}: added at the end of the month, so not yet in the balance.`] : []),
    "Entries are never edited or deleted: a mistake is cancelled by a correction, and both appear here.",
    "Total return = interest paid for the months in the period as a % of the money invested, each deposit counted from",
    "the day it arrived (balance × days). Yearly return = the same as a rate per year. Not compounded.",
  ]) {
    text(p, note, M, y, { size: 7.5, color: MUTED, width: W - 2 * M });
    y -= 11;
  }
  pages.forEach((pg, i) => {
    pg.drawRectangle({ x: M, y: 34, width: W - 2 * M, height: 0.4, color: RULE });
    text(pg, `Nordstar Access · Capital account statement · ${formatDate(s.from)} to ${formatDate(s.to)}`, M, 22, { size: 7.5, color: MUTED });
    text(pg, `Page ${i + 1} of ${pages.length}`, W - M, 22, { size: 7.5, color: MUTED, right: true });
  });
  return doc.save();
}
