// Turn database errors into plain messages. Never echo raw errors (they could contain data).
export function friendlyDbError(message: string | undefined | null): string {
  const m = message ?? "";
  if (/future/.test(m)) return "The value date cannot be in the future.";
  if (/account is closed/.test(m)) return "This account is closed. Nothing can be added or changed.";
  if (/already closed/.test(m)) return "This account is already closed.";
  if (/does not match/.test(m)) return "The name typed does not match this client. Type it exactly as shown.";
  if (/balance must be zero/.test(m)) return "The capital balance must be zero before closing. Record the final withdrawal first.";
  if (/has entries/.test(m)) return "This client has entries and cannot be deleted. Close the account instead.";
  if (/already cancelled/.test(m)) return "That entry was already cancelled.";
  if (/correction cannot be edited/.test(m)) return "A correction cannot be edited.";
  if (/cannot be moved/.test(m)) return "A rate cannot be moved to another client.";
  if (/amount_check/.test(m)) return "Enter an amount greater than zero.";
  if (/cannot itself be reversed/.test(m)) return "A correction cannot itself be reversed. Add a new entry instead.";
  if (/same client/.test(m)) return "That entry belongs to a different client.";
  if (/ledger_entries_reverses_id_key|duplicate key.*reverses/.test(m)) return "That entry has already been reversed.";
  if (/interest_rates_client_id_effective_from_key/.test(m)) return "A rate already starts on that date. Choose another date.";
  if (/payout_has_month|month_is_first_day/.test(m)) return "Choose the month this interest payout is for.";
  if (/annual_rate/.test(m)) return "The annual rate must be between 0% and 120%.";
  if (/monthly_rate/.test(m)) return "The monthly rate must be between 0% and 10%.";
  if (/already decided/.test(m)) return "This request was already approved, rejected or cancelled.";
  if (/too many open requests/.test(m)) return "You have 10 open requests. Wait for some to be decided, or cancel one.";
  if (/give a reason/.test(m)) return "Give the client a reason.";
  if (/unknown request/.test(m)) return "Unknown request.";
  if (/only the admin can approve/.test(m)) return "Only the admin can approve or reject a request.";
  if (/row-level security|permission denied/.test(m)) return "You do not have permission to do that.";
  return "Something went wrong. Nothing was saved. Please try again.";
}
