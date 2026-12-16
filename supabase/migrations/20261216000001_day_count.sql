-- How a day's interest is counted (owner's decision, 16 Dec 2026): actual days ÷ 365 by default.
--   actual_365: balance × annual rate ÷ 365 per day (Actual/365 Fixed; leap years still ÷ 365).
--   month:      balance × monthly rate ÷ days in that month per day (a full month = exactly the monthly rate).
-- Calculated in the app (src/lib/interest.ts); changing it changes every month's figure, past months included.
-- Admin-only, like the timezone and the rate basis.
alter table public.app_settings
  add column day_count text not null default 'actual_365' check (day_count in ('actual_365', 'month'));
grant update (day_count) on public.app_settings to authenticated;
