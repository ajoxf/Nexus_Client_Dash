-- Per-client choice of whether that client sees their interest rate (owner's request, 16 Dec 2026).
-- null = follow the default in app_settings.show_rate_to_clients; true = show; false = hide.
-- Display only. Admin-only to change: the clients_update policy already allows only the admin, and the column grant
-- below is the only new thing anyone can update. Changes are audit-logged by the existing audit_clients trigger.
alter table public.clients add column show_rate boolean;
comment on column public.clients.show_rate is 'null = follow app_settings.show_rate_to_clients; true = show; false = hide';
grant update (show_rate) on public.clients to authenticated;
