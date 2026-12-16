-- Owner's decisions, 16 Dec 2026:
-- 1. Interest rates become a STAFF-ONLY guide. Clients see what was actually paid and the return it gives,
--    never a rate, "interest due" or "outstanding".
-- 2. The admin can remove a client, after typing the client's name to confirm:
--    - a client with NO entries (e.g. created by mistake) is deleted permanently;
--    - a client WITH entries is CLOSED: login removed (by the app), hidden from lists and totals,
--      history kept read-only. Closing needs a capital balance of exactly zero. A closed account takes no new entries.
--      The ledger stays append-only: entries are never deleted.

-- 1. Rates: staff only.
drop policy rates_read on public.interest_rates;
create policy rates_read on public.interest_rates for select to authenticated using (private.is_staff());

-- 2. Closed accounts.
alter table public.clients
  add column closed_at timestamptz,
  add column closed_by uuid,
  add constraint closed_is_inactive check (closed_at is null or not is_active);

-- New entries are refused for a closed account (same rules as before otherwise).
create or replace function private.ledger_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  orig public.ledger_entries;
begin
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  new.created_at := now();

  if exists (select 1 from public.clients where id = new.client_id and closed_at is not null) then
    raise exception 'this account is closed; no new entries' using errcode = 'check_violation';
  end if;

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

-- Rates cannot be added to a closed account either.
create function private.rates_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.clients where id = new.client_id and closed_at is not null) then
    raise exception 'this account is closed; no new entries' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger rates_not_closed before insert on public.interest_rates
  for each row execute function private.rates_before_insert();

-- The admin closes an account. The name must be typed exactly, as a guard against the wrong client.
create function public.close_client(cid uuid, confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
  bal numeric(18, 2);
begin
  if not private.is_admin() then
    raise exception 'only the admin can close an account' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.clients where id = cid for update;
  if not found then raise exception 'unknown client' using errcode = 'no_data_found'; end if;
  if c.closed_at is not null then raise exception 'this account is already closed' using errcode = 'check_violation'; end if;
  if confirm_name is distinct from c.display_name then
    raise exception 'the name typed does not match this client' using errcode = 'check_violation';
  end if;
  select b.balance into bal from public.client_balances b where b.client_id = cid;
  if coalesce(bal, 0) <> 0 then
    raise exception 'the capital balance must be zero before closing; record the final withdrawal first' using errcode = 'check_violation';
  end if;
  update public.clients set is_active = false, closed_at = now(), closed_by = (select auth.uid()) where id = cid;
  insert into public.audit_log (actor, action, table_name, row_id) values ((select auth.uid()), 'close_client', 'clients', cid);
end
$$;

-- The admin deletes a client that has no entries at all (not even cancelled ones).
-- Its rates and login profile go with it; the app then removes the login itself.
create function public.delete_client(cid uuid, confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
begin
  if not private.is_admin() then
    raise exception 'only the admin can delete a client' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.clients where id = cid for update;
  if not found then raise exception 'unknown client' using errcode = 'no_data_found'; end if;
  if confirm_name is distinct from c.display_name then
    raise exception 'the name typed does not match this client' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ledger_entries where client_id = cid) then
    raise exception 'this client has entries and cannot be deleted; close the account instead' using errcode = 'check_violation';
  end if;
  delete from public.interest_rates where client_id = cid;
  delete from public.profiles where client_id = cid;
  delete from public.clients where id = cid;
  insert into public.audit_log (actor, action, table_name, row_id) values ((select auth.uid()), 'delete_client', 'clients', cid);
end
$$;

revoke all on function public.close_client(uuid, text) from public, anon;
revoke all on function public.delete_client(uuid, text) from public, anon;
grant execute on function public.close_client(uuid, text) to authenticated;
grant execute on function public.delete_client(uuid, text) to authenticated;

------------------------------------------------------------------------------
-- 3. The admin can edit every part of a client (owner's request, 16 Dec 2026).
--    Name: already updatable by the admin. Login email: changed by the app (auth admin API).
--    Rates (a staff-only guide): the admin may now correct or remove a rate row.
--    Entries stay append-only: "edit" = a correction of the old entry plus the new entry, in ONE transaction.
------------------------------------------------------------------------------
create policy rates_update on public.interest_rates for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy rates_delete on public.interest_rates for delete to authenticated using (private.is_admin());
grant update (monthly_rate, annual_rate, effective_from) on public.interest_rates to authenticated;
grant delete on public.interest_rates to authenticated;

-- Closed accounts: rates can be neither added, changed nor removed.
create or replace function private.rates_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := case when tg_op = 'DELETE' then old.client_id else new.client_id end;
begin
  if exists (select 1 from public.clients where id = cid and closed_at is not null) then
    raise exception 'this account is closed; no new entries' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.client_id <> old.client_id then
    raise exception 'a rate cannot be moved to another client' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
drop trigger rates_not_closed on public.interest_rates;
create trigger rates_not_closed before insert or update or delete on public.interest_rates
  for each row execute function private.rates_before_insert();

create function private.audit_rate_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, action, table_name, row_id, details)
  values ((select auth.uid()), 'delete', 'interest_rates', old.id, jsonb_build_object('client_id', old.client_id));
  return null;
end
$$;
create trigger audit_rates_delete after delete on public.interest_rates
  for each row execute function private.audit_rate_delete();

-- Edit an entry: cancels the old one with a correction and adds the replacement, all or nothing.
-- Runs with the CALLER's rights (security invoker), so the usual row-level security applies: staff only.
create function public.correct_entry(
  entry_id uuid, new_type public.entry_type, new_amount numeric, new_value_date date,
  new_interest_month date, new_description text
) returns uuid
language plpgsql set search_path = '' as $$
declare
  orig public.ledger_entries;
  new_id uuid;
begin
  if not private.is_staff() then
    raise exception 'only staff can edit entries' using errcode = 'insufficient_privilege';
  end if;
  if new_type not in ('capital_in', 'capital_out', 'interest_payout') then
    raise exception 'choose the type of entry' using errcode = 'check_violation';
  end if;
  select * into orig from public.ledger_entries where id = entry_id;
  if not found then raise exception 'unknown entry' using errcode = 'no_data_found'; end if;
  if orig.entry_type = 'reversal' then
    raise exception 'a correction cannot be edited' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ledger_entries where reverses_id = orig.id) then
    raise exception 'this entry was already cancelled' using errcode = 'check_violation';
  end if;
  insert into public.ledger_entries (client_id, entry_type, amount, value_date, reverses_id, description)
  values (orig.client_id, 'reversal', orig.amount, private.app_today(), orig.id, 'Correction: replaced by an edited entry');
  insert into public.ledger_entries (client_id, entry_type, amount, value_date, interest_month, description)
  values (orig.client_id, new_type, new_amount, new_value_date,
          case when new_type = 'interest_payout' then new_interest_month end, nullif(btrim(new_description), ''))
  returning id into new_id;
  return new_id;
end
$$;
revoke all on function public.correct_entry(uuid, public.entry_type, numeric, date, date, text) from public, anon;
grant execute on function public.correct_entry(uuid, public.entry_type, numeric, date, date, text) to authenticated;
