-- Whether clients see their interest rate on their page (owner's decision, 16 Dec 2026: the admin chooses; off by
-- default). Display only: a client can already read their own rate rows, which interest accrued is worked out from.
-- Admin-only, like the other settings.
alter table public.app_settings add column show_rate_to_clients boolean not null default false;
grant update (show_rate_to_clients) on public.app_settings to authenticated;
