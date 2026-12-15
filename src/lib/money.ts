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

/** Monthly rate as a percentage string, e.g. 0.01 -> "1.00%". */
export function formatRate(rate: Dec | string | null | undefined): string {
  if (rate === null || rate === undefined) return EMPTY;
  return `${new D(rate).times(100).toDecimalPlaces(4).toFixed(2)}%`;
}

/** Parse a user-typed amount ("12,345.6") into an exact 2-dp string, or null if invalid. */
export function parseAmount(input: string): string | null {
  const s = input.replace(/,/g, "").trim();
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(s)) return null;
  const d = new D(s);
  return d.gt(0) ? d.toFixed(2) : null;
}
