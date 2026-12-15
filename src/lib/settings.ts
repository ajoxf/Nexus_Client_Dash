import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { DEFAULT_TIMEZONE, isValidTimezone } from "./dates";

/** The configured timezone (readable without signing in; it is not personal data). Once per request. */
export const getTimezone = cache(async (): Promise<string> => {
  const sb = await createClient();
  const { data } = await sb.from("app_settings").select("timezone").maybeSingle();
  const tz = data?.timezone;
  return tz && isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
});
