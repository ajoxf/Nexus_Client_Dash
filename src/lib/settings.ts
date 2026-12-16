import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { DEFAULT_TIMEZONE, isValidTimezone } from "./dates";
import type { RateBasis } from "./money";
import type { DayCount } from "./interest";

/** The configured timezone (readable without signing in; it is not personal data). Once per request. */
const getSettings = cache(async () => {
  const sb = await createClient();
  const { data } = await sb.from("app_settings").select("timezone, rate_basis, day_count, show_rate_to_clients").maybeSingle();
  return data;
});

export const getTimezone = cache(async (): Promise<string> => {
  const tz = (await getSettings())?.timezone;
  return tz && isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
});

/** How rates are shown and entered: per annum (default) or per month. */
export const getRateBasis = cache(async (): Promise<RateBasis> =>
  (await getSettings())?.rate_basis === "monthly" ? "monthly" : "annual");

/** How a day's interest is counted: actual days ÷ 365 (default) or monthly rate ÷ days in the month. */
export const getDayCount = cache(async (): Promise<DayCount> =>
  (await getSettings())?.day_count === "month" ? "month" : "actual_365");

/** Whether clients see their interest rate on their page (admin setting; off by default). */
export const getShowRateToClients = cache(async (): Promise<boolean> => (await getSettings())?.show_rate_to_clients === true);
