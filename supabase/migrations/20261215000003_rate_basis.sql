-- Interest rates may be entered per month or per annum (owner's decision).
-- Simple, not compounded: an annual rate is spread evenly over 12 months, so 12% p.a. = 1% p.m.
-- A rate is stored exactly as entered (one of the two columns), so 10% p.a. stays exactly 10%.
alter table public.interest_rates alter column monthly_rate drop not null;
alter table public.interest_rates
  add column annual_rate numeric(8, 6) check (annual_rate >= 0 and annual_rate <= 1.2),
  add constraint rate_has_one_basis check (num_nonnulls(monthly_rate, annual_rate) = 1);
grant insert (annual_rate) on public.interest_rates to authenticated;

-- How rates are shown and entered everywhere. Default per annum. Admin-only, like the timezone.
alter table public.app_settings
  add column rate_basis text not null default 'annual' check (rate_basis in ('monthly', 'annual'));
grant update (rate_basis) on public.app_settings to authenticated;
