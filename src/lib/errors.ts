// Turn database errors into plain messages. Never echo raw errors (they could contain data).
export function friendlyDbError(message: string | undefined | null): string {
  const m = message ?? "";
  if (/negative/.test(m)) return "This would take the capital balance below zero.";
  if (/future/.test(m)) return "The value date cannot be in the future (Gulf Standard Time).";
  if (/cannot itself be reversed/.test(m)) return "A correction cannot itself be reversed. Add a new entry instead.";
  if (/same client/.test(m)) return "That entry belongs to a different client.";
  if (/ledger_entries_reverses_id_key|duplicate key.*reverses/.test(m)) return "That entry has already been reversed.";
  if (/interest_rates_client_id_effective_from_key/.test(m)) return "A rate already starts on that date. Choose another date.";
  if (/payout_has_month|month_is_first_day/.test(m)) return "Choose the month this interest payout is for.";
  if (/monthly_rate/.test(m)) return "The monthly rate must be between 0% and 10%.";
  if (/row-level security|permission denied/.test(m)) return "You do not have permission to do that.";
  return "Something went wrong. Nothing was saved. Please try again.";
}
