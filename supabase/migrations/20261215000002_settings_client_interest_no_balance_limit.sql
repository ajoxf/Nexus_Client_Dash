-- 1. App settings (single row): display/business timezone, admin-editable. Default Dubai (GST, UTC+4).
-- 2. Clients may read their OWN interest rates (owner's decision); never another client's.
-- 3. No balance limit: withdrawals may exceed the balance; the ledger just records them.

create table public.app_settings (
  id         boolean primary key default true check (id),
  timezone   text not null default 'Asia/Dubai',
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.app_settings default values;

create function private.settings_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.timezone; -- raises an error for an unknown timezone
  new.updated_at := now();
  if (select auth.uid()) is not null then new.updated_by := (select auth.uid()); end if;
  return new;
end
$$;
create trigger settings_before_write before insert or update on public.app_settings
  for each row execute function private.settings_before_write();
create trigger settings_no_delete before delete or truncate on public.app_settings
  for each statement execute function private.ledger_block_change();

-- Today's date in the configured timezone.
create function private.app_today() returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone s.timezone)::date from public.app_settings s
$$;
revoke all on function private.app_today() from public, anon;
grant execute on function private.app_today() to authenticated;

alter table public.app_settings enable row level security;
create policy settings_read on public.app_settings for select to anon, authenticated using (true);
create policy settings_update on public.app_settings for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to anon, authenticated;
grant update (timezone) on public.app_settings to authenticated;

-- Audit: app_settings has no uuid id.
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rid uuid;
  changed text[];
  det jsonb := '{}'::jsonb;
begin
  if tg_table_name = 'profiles' then rid := new.user_id;
  elsif tg_table_name = 'app_settings' then rid := null;
  else rid := new.id; end if;
  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into changed
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at', 'updated_by');
    det := jsonb_build_object('changed', coalesce(to_jsonb(changed), '[]'::jsonb));
  end if;
  if tg_table_name = 'ledger_entries' then
    det := det || jsonb_build_object('client_id', new.client_id, 'entry_type', new.entry_type,
                                     'amount', new.amount, 'currency', new.currency);
  end if;
  if tg_table_name = 'app_settings' then
    det := det || jsonb_build_object('timezone', new.timezone);
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, details)
  values ((select auth.uid()), lower(tg_op), tg_table_name, rid, det);
  return null;
end
$$;
create trigger audit_settings after update on public.app_settings for each row execute function private.audit_row();

-- Ledger insert rules: future dates use the configured timezone; no balance limit.
create or replace function private.ledger_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  orig public.ledger_entries;
begin
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  new.created_at := now();

  if new.value_date > private.app_today() then
    raise exception 'value date cannot be in the future' using errcode = 'check_violation';
  end if;

  if new.entry_type = 'reversal' then
    select * into orig from public.ledger_entries where id = new.reverses_id;
    if not found or orig.client_id <> new.client_id then
      raise exception 'reversal must target an entry of the same client' using errcode = 'check_violation';
    end if;
    if orig.entry_type = 'reversal' then
      raise exception 'a reversal cannot itself be reversed; add a new entry instead' using errcode = 'check_violation';
    end if;
    new.amount := orig.amount;
    new.currency := orig.currency;
    new.interest_month := null;
  end if;
  return new;
end
$$;
drop view private.ledger_effects_all;

-- Clients read their own rates.
drop policy rates_read on public.interest_rates;
create policy rates_read on public.interest_rates for select to authenticated using (private.can_read_client(client_id));
