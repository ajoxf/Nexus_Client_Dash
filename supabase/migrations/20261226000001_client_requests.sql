-- Client requests (owner's request, 26 Dec 2026): a client asks for a deposit, a withdrawal or an interest payout.
-- A request moves no money and changes no balance. The ADMIN approves it (which records the ledger entry, in the same
-- transaction) or rejects it (with a reason the client sees). The client may cancel a request while it is pending.
-- Clients write only through the insert below (own account, pending, limited columns); every status change goes
-- through the functions at the end, which check who is calling.

create type public.request_kind as enum ('deposit', 'withdrawal', 'interest_payout');
create type public.request_status as enum ('pending', 'approved', 'rejected', 'cancelled');

create table public.requests (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.clients (id) on delete cascade,
  kind            public.request_kind not null,
  amount          numeric(18, 2) not null check (amount > 0),
  currency        text not null default 'USD' check (currency = 'USD'),
  note            text check (length(note) <= 500),
  status          public.request_status not null default 'pending',
  created_at      timestamptz not null default now(),
  created_by      uuid not null,
  decided_at      timestamptz,
  decided_by      uuid,
  decision_note   text check (length(decision_note) <= 500),
  ledger_entry_id uuid unique references public.ledger_entries (id),
  constraint decided_when_not_pending check ((status = 'pending') = (decided_at is null)),
  constraint approved_has_entry check ((status = 'approved') = (ledger_entry_id is not null))
);
create index requests_client on public.requests (client_id, created_at desc);
create index requests_pending on public.requests (created_at) where status = 'pending';

-- A new request is always the caller's own, pending and undecided, whatever was sent.
create function private.requests_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.clients where id = new.client_id and closed_at is not null) then
    raise exception 'this account is closed; no new entries' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.requests where client_id = new.client_id and status = 'pending') >= 10 then
    raise exception 'too many open requests' using errcode = 'check_violation';
  end if;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.status := 'pending';
  new.currency := 'USD';
  new.decided_at := null;
  new.decided_by := null;
  new.decision_note := null;
  new.ledger_entry_id := null;
  new.note := nullif(btrim(new.note), '');
  return new;
end
$$;
create trigger requests_before_insert before insert on public.requests
  for each row execute function private.requests_before_insert();

create trigger audit_requests after insert or update on public.requests
  for each row execute function private.audit_row();

alter table public.requests enable row level security;
create policy requests_read on public.requests for select to authenticated using (private.can_read_client(client_id));
-- Only a client, for their own (open) account, with two-factor.
create policy requests_insert on public.requests for insert to authenticated
  with check (private.has_mfa() and private.my_role() = 'client' and client_id = private.my_client_id());

grant select on public.requests to authenticated;
grant insert (client_id, kind, amount, note) on public.requests to authenticated;

-- A closed account has no open requests.
create function private.cancel_requests_on_close() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.closed_at is not null and old.closed_at is null then
    update public.requests
       set status = 'cancelled', decided_at = now(), decided_by = (select auth.uid()),
           decision_note = 'Account closed'
     where client_id = new.id and status = 'pending';
  end if;
  return null;
end
$$;
create trigger clients_cancel_requests after update of closed_at on public.clients
  for each row execute function private.cancel_requests_on_close();

------------------------------------------------------------------------------
-- Decisions
------------------------------------------------------------------------------

-- The admin approves: records the ledger entry (amount and value date as actually received or paid) and marks the
-- request approved, all or nothing.
create function public.approve_request(
  request_id uuid, entry_amount numeric, entry_value_date date, entry_interest_month date, entry_description text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.requests;
  t public.entry_type;
  new_id uuid;
begin
  if not private.is_admin() then
    raise exception 'only the admin can approve or reject a request' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.requests where id = request_id for update;
  if not found then raise exception 'unknown request' using errcode = 'no_data_found'; end if;
  if r.status <> 'pending' then raise exception 'this request was already decided' using errcode = 'check_violation'; end if;
  t := case r.kind when 'deposit' then 'capital_in' when 'withdrawal' then 'capital_out' else 'interest_payout' end;
  insert into public.ledger_entries (client_id, entry_type, amount, value_date, interest_month, description)
  values (r.client_id, t, entry_amount, entry_value_date,
          case when t = 'interest_payout' then entry_interest_month end, nullif(btrim(entry_description), ''))
  returning id into new_id;
  update public.requests
     set status = 'approved', decided_at = now(), decided_by = (select auth.uid()), ledger_entry_id = new_id
   where id = request_id;
  return new_id;
end
$$;

-- The admin rejects, with a reason the client sees.
create function public.reject_request(request_id uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.requests;
begin
  if not private.is_admin() then
    raise exception 'only the admin can approve or reject a request' using errcode = 'insufficient_privilege';
  end if;
  if nullif(btrim(reason), '') is null or length(reason) > 500 then
    raise exception 'give a reason for rejecting' using errcode = 'check_violation';
  end if;
  select * into r from public.requests where id = request_id for update;
  if not found then raise exception 'unknown request' using errcode = 'no_data_found'; end if;
  if r.status <> 'pending' then raise exception 'this request was already decided' using errcode = 'check_violation'; end if;
  update public.requests
     set status = 'rejected', decided_at = now(), decided_by = (select auth.uid()), decision_note = btrim(reason)
   where id = request_id;
end
$$;

-- The client withdraws their own request while it is still pending.
create function public.cancel_request(request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.requests;
begin
  select * into r from public.requests where id = request_id for update;
  if not found or not private.has_mfa() or private.my_client_id() is distinct from r.client_id then
    raise exception 'unknown request' using errcode = 'no_data_found';
  end if;
  if r.status <> 'pending' then raise exception 'this request was already decided' using errcode = 'check_violation'; end if;
  update public.requests
     set status = 'cancelled', decided_at = now(), decided_by = (select auth.uid())
   where id = request_id;
end
$$;

revoke all on function public.approve_request(uuid, numeric, date, date, text) from public, anon;
revoke all on function public.reject_request(uuid, text) from public, anon;
revoke all on function public.cancel_request(uuid) from public, anon;
grant execute on function public.approve_request(uuid, numeric, date, date, text) to authenticated;
grant execute on function public.reject_request(uuid, text) to authenticated;
grant execute on function public.cancel_request(uuid) to authenticated;
