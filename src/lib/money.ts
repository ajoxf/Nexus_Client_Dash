import Decimal from "decimal.js";

// Money is exact. Never use JS numbers for amounts.
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

export const EMPTY = "—";

/** "USD 100,000.00". null/undefined means "not measured" and renders as an em dash, never 0.00. */
export function formatMoney(amount: Dec | string | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined || !currency) return EMPTY;
  const d = new D(amount).toDecimalPlaces(2, D.ROUND_HALF_UP);
  const [int, frac] = d.abs().toFixed(2).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${d.isNegative() ? "−" : ""}${currency} ${grouped}.${frac}`;
}

/**
 * "100,000.00", for a figure whose currency is named in its column heading or label.
 * null/undefined means "not measured" and renders as an em dash, never 0.00.
 */
export function formatAmount(amount: Dec | string | null | undefined): string {
  if (amount === null || amount === undefined) return EMPTY;
  const d = new D(amount).toDecimalPlaces(2, D.ROUND_HALF_UP);
  const [int, frac] = d.abs().toFixed(2).split(".");
  return `${d.isNegative() ? "−" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac}`;
}

/** The one currency shared by every row, or null if they differ (then each row shows its own code). */
export function sharedCurrency(currencies: (string | null | undefined)[]): string | null {
  const set = new Set(currencies.filter(Boolean));
  return set.size === 1 ? [...set][0]! : null;
}

export type RateBasis = "monthly" | "annual";
export const RATE_SUFFIX: Record<RateBasis, string> = { monthly: "p.m.", annual: "p.a." };

/**
 * A stored rate shown on the chosen basis, e.g. "12.00% p.a." or "1.00% p.m.".
 * Simple conversion (× or ÷ 12). Two decimals, or up to four when needed (10% p.a. = "0.8333% p.m.").
 */
export function formatRate(
  rate: { monthly_rate: string | null; annual_rate?: string | null } | null | undefined,
  basis: RateBasis,
): string {
  if (!rate) return EMPTY;
  const m = rate.monthly_rate ?? null;
  const a = rate.annual_rate ?? null;
  if (m === null && a === null) return EMPTY;
  const value =
    basis === "annual" ? (a !== null ? new D(a) : new D(m!).times(12)) : m !== null ? new D(m) : new D(a!).dividedBy(12);
  const pct = value.times(100).toDecimalPlaces(4, D.ROUND_HALF_UP);
  const text = pct.decimalPlaces() <= 2 ? pct.toFixed(2) : pct.toString();
  return `${text}% ${RATE_SUFFIX[basis]}`;
}

/** Parse a typed percentage on the given basis into the stored fraction, or null if out of range. */
export function parseRatePercent(input: string, basis: RateBasis): string | null {
  const s = input.replace("%", "").trim();
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(s)) return null;
  const r = new D(s).dividedBy(100);
  const max = basis === "annual" ? 1.2 : 0.1;
  return r.gte(0) && r.lte(max) ? r.toFixed(6) : null;
}

/** Parse a user-typed amount ("12,345.6") into an exact 2-dp string, or null if invalid. */
export function parseAmount(input: string): string | null {
  const s = input.replace(/,/g, "").trim();
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(s)) return null;
  const d = new D(s);
  return d.gt(0) ? d.toFixed(2) : null;
}

/** A fraction as a percentage with 2 decimals ("12.00%"), or "—" when it cannot be computed. */
export function formatPercent(fraction: Dec | null | undefined, suffix = ""): string {
  if (fraction === null || fraction === undefined) return EMPTY;
  return `${fraction.times(100).toFixed(2, D.ROUND_HALF_UP)}%${suffix ? ` ${suffix}` : ""}`;
}
