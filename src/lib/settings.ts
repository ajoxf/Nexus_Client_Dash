import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { DEFAULT_TIMEZONE, isValidTimezone } from "./dates";
import type { RateBasis } from "./money";

/** The configured timezone (readable without signing in; it is not personal data). Once per request. */
const getSettings = cache(async () => {
  const sb = await createClient();
  const { data } = await sb.from("app_settings").select("timezone, rate_basis").maybeSingle();
  return data;
});

export const getTimezone = cache(async (): Promise<string> => {
  const tz = (await getSettings())?.timezone;
  return tz && isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
});

/** How rates are shown and entered: per annum (default) or per month. */
export const getRateBasis = cache(async (): Promise<RateBasis> =>
  (await getSettings())?.rate_basis === "monthly" ? "monthly" : "annual");
