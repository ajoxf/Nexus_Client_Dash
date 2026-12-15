-- Nexus Client Dashboard: core schema, access control and append-only ledger.
-- Access is enforced HERE (grants + row-level security), not only in page code.
-- Every data access requires a two-factor (aal2) session.

------------------------------------------------------------------------------
-- 0. Lock down defaults. Hosted Supabase grants new public tables to anon and
--    authenticated by default; we revoke that and grant explicitly below.
------------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

------------------------------------------------------------------------------
-- 1. Types and tables
------------------------------------------------------------------------------
create type public.app_role as enum ('admin', 'accountant', 'client');
create type public.entry_type as enum ('capital_in', 'capital_out', 'interest_payout', 'reversal');

create table public.clients (
  id           uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 200),
  is_active    boolean not null default true,
  currency     text not null default 'USD' check (currency = 'USD'),
  created_at   timestamptz not null default now(),
  created_by   uuid
);

-- One row per login. A client login is tied to exactly one client account.
create table public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       public.app_role not null,
  client_id  uuid references public.clients (id),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  constraint client_role_has_client check ((role = 'client') = (client_id is not null))
);
create unique index profiles_one_login_per_client on public.profiles (client_id) where client_id is not null;

-- Monthly interest rate per client, with history (a new row from a date replaces the old rate).
create table public.interest_rates (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id),
  monthly_rate   numeric(8, 6) not null check (monthly_rate >= 0 and monthly_rate <= 0.1),
  effective_from date not null,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  unique (client_id, effective_from)
);

-- Append-only ledger. Corrections are 'reversal' entries; rows are never updated or deleted.
create table public.ledger_entries (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id),
  entry_type     public.entry_type not null,
  amount         numeric(18, 2) not null check (amount > 0),
  currency       text not null default 'USD' check (currency = 'USD'),
  value_date     date not null,
  interest_month date,
  description    text check (length(description) <= 500),
  reverses_id    uuid unique references public.ledger_entries (id),
  created_at     timestamptz not null default now(),
  created_by     uuid not null,
  constraint reversal_has_target check ((entry_type = 'reversal') = (reverses_id is not null)),
  constraint payout_has_month check ((entry_type = 'interest_payout') = (interest_month is not null)),
  constraint month_is_first_day check (interest_month is null or extract(day from interest_month) = 1)
);
create index ledger_entries_client_date on public.ledger_entries (client_id, value_date);

-- Audit log: ids and actions only, never names or emails.
create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  action     text not null,
  table_name text,
  row_id     uuid,
  details    jsonb not null default '{}'::jsonb
);

------------------------------------------------------------------------------
-- 2. Helper functions used by policies (SECURITY DEFINER, fixed search_path)
------------------------------------------------------------------------------
create function private.has_mfa() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
$$;

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role
  from public.profiles p
  left join public.clients c on c.id = p.client_id
  where p.user_id = (select auth.uid())
    and p.is_active
    and (p.role <> 'client' or c.is_active)
$$;

create function private.my_client_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.client_id
  from public.profiles p
  join public.clients c on c.id = p.client_id
  where p.user_id = (select auth.uid()) and p.is_active and c.is_active and p.role = 'client'
$$;

create function private.is_staff() returns boolean
language sql stable set search_path = '' as $$
  select private.has_mfa() and coalesce(private.my_role() in ('admin', 'accountant'), false)
$$;

create function private.is_admin() returns boolean
language sql stable set search_path = '' as $$
  select private.has_mfa() and coalesce(private.my_role() = 'admin', false)
$$;

create function private.can_read_client(cid uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.is_staff() or (private.has_mfa() and cid = private.my_client_id())
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

------------------------------------------------------------------------------
-- 3. Ledger integrity triggers
------------------------------------------------------------------------------
create function private.ledger_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  orig public.ledger_entries;
  delta_in numeric(18, 2) := 0;
  delta_out numeric(18, 2) := 0;
  bal numeric(18, 2);
  today_gst date := (now() at time zone 'Asia/Dubai')::date;
begin
  -- The author is whoever is signed in; it cannot be spoofed through the API.
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  new.created_at := now();

  -- Serialise entries per client so the balance check below is race-free.
  perform 1 from public.clients where id = new.client_id for update;

  if new.value_date > today_gst then
    raise exception 'value date cannot be in the future (Gulf Standard Time)' using errcode = 'check_violation';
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
    if orig.entry_type = 'capital_in' then delta_in := -orig.amount; end if;
    if orig.entry_type = 'capital_out' then delta_out := -orig.amount; end if;
  elsif new.entry_type = 'capital_in' then
    delta_in := new.amount;
  elsif new.entry_type = 'capital_out' then
    delta_out := new.amount;
  end if;

  select coalesce(sum(case when effective_type = 'capital_in' then signed_amount end), 0)
       - coalesce(sum(case when effective_type = 'capital_out' then signed_amount end), 0)
    into bal
  from private.ledger_effects_all where client_id = new.client_id;

  if bal + delta_in - delta_out < 0 then
    raise exception 'entry would make the capital balance negative' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create function private.ledger_block_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'ledger entries are append-only; add a reversal instead' using errcode = 'insufficient_privilege';
end
$$;

-- Internal effects view (no RLS context needed; used only by the trigger above).
create view private.ledger_effects_all as
select e.client_id,
       case when e.entry_type = 'reversal' then o.entry_type else e.entry_type end as effective_type,
       case when e.entry_type = 'reversal' then -e.amount else e.amount end as signed_amount
from public.ledger_entries e
left join public.ledger_entries o on o.id = e.reverses_id;
revoke all on private.ledger_effects_all from public, anon, authenticated;

create trigger ledger_before_insert before insert on public.ledger_entries
  for each row execute function private.ledger_before_insert();
create trigger ledger_no_update before update or delete on public.ledger_entries
  for each row execute function private.ledger_block_change();
create trigger ledger_no_truncate before truncate on public.ledger_entries
  for each statement execute function private.ledger_block_change();

-- Stamp authors on staff-written tables.
create function private.stamp_created_by() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  return new;
end
$$;
create trigger clients_stamp before insert on public.clients
  for each row execute function private.stamp_created_by();
create trigger rates_stamp before insert on public.interest_rates
  for each row execute function private.stamp_created_by();

------------------------------------------------------------------------------
-- 4. Audit triggers (ids and changed column names only)
------------------------------------------------------------------------------
create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rid uuid;
  changed text[];
  det jsonb := '{}'::jsonb;
begin
  if tg_table_name = 'profiles' then rid := new.user_id; else rid := new.id; end if;
  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into changed
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value;
    det := jsonb_build_object('changed', coalesce(to_jsonb(changed), '[]'::jsonb));
  end if;
  if tg_table_name = 'ledger_entries' then
    det := det || jsonb_build_object('client_id', new.client_id, 'entry_type', new.entry_type,
                                     'amount', new.amount, 'currency', new.currency);
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, details)
  values ((select auth.uid()), lower(tg_op), tg_table_name, rid, det);
  return null;
end
$$;
create trigger audit_clients after insert or update on public.clients for each row execute function private.audit_row();
create trigger audit_profiles after insert or update on public.profiles for each row execute function private.audit_row();
create trigger audit_rates after insert or update on public.interest_rates for each row execute function private.audit_row();
create trigger audit_ledger after insert on public.ledger_entries for each row execute function private.audit_row();

-- Called by the app after a successful two-factor sign-in.
create function public.record_login() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.has_mfa() then
    raise exception 'not signed in with two-factor' using errcode = 'insufficient_privilege';
  end if;
  insert into public.audit_log (actor, action) values ((select auth.uid()), 'login');
end
$$;
revoke all on function public.record_login() from public, anon;
grant execute on function public.record_login() to authenticated;

------------------------------------------------------------------------------
-- 5. Read views (security_invoker: the caller's RLS applies)
------------------------------------------------------------------------------
create view public.ledger_view with (security_invoker = true) as
select e.id, e.client_id, e.entry_type, e.amount, e.currency, e.value_date, e.interest_month,
       e.description, e.reverses_id, e.created_at,
       case when e.entry_type = 'reversal' then o.entry_type else e.entry_type end as effective_type,
       case when e.entry_type = 'reversal' then -e.amount else e.amount end as signed_amount,
       r.id as reversed_by_id
from public.ledger_entries e
left join public.ledger_entries o on o.id = e.reverses_id
left join public.ledger_entries r on r.reverses_id = e.id;

create view public.client_balances with (security_invoker = true) as
select c.id as client_id,
       c.currency,
       coalesce(sum(v.signed_amount) filter (where v.effective_type = 'capital_in'), 0)::numeric(18, 2) as capital_in_total,
       coalesce(sum(v.signed_amount) filter (where v.effective_type = 'capital_out'), 0)::numeric(18, 2) as capital_out_total,
       coalesce(sum(v.signed_amount) filter (where v.effective_type = 'interest_payout'), 0)::numeric(18, 2) as interest_paid_total,
       (coalesce(sum(v.signed_amount) filter (where v.effective_type = 'capital_in'), 0)
        - coalesce(sum(v.signed_amount) filter (where v.effective_type = 'capital_out'), 0))::numeric(18, 2) as balance,
       max(v.value_date) as last_entry_date,
       count(v.id) as entry_count
from public.clients c
left join public.ledger_view v on v.client_id = c.id
group by c.id, c.currency;

------------------------------------------------------------------------------
-- 6. Row-level security
------------------------------------------------------------------------------
alter table public.clients        enable row level security;
alter table public.profiles       enable row level security;
alter table public.interest_rates enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.audit_log      enable row level security;

create policy clients_read   on public.clients for select to authenticated using (private.can_read_client(id));
create policy clients_insert on public.clients for insert to authenticated with check (private.is_admin());
create policy clients_update on public.clients for update to authenticated using (private.is_admin()) with check (private.is_admin());

create policy profiles_read on public.profiles for select to authenticated
  using ((user_id = (select auth.uid()) and private.has_mfa()) or private.is_admin());

create policy rates_read   on public.interest_rates for select to authenticated using (private.is_staff());
create policy rates_insert on public.interest_rates for insert to authenticated with check (private.is_admin());

create policy ledger_read   on public.ledger_entries for select to authenticated using (private.can_read_client(client_id));
create policy ledger_insert on public.ledger_entries for insert to authenticated with check (private.is_staff());

create policy audit_read on public.audit_log for select to authenticated using (private.is_admin());

------------------------------------------------------------------------------
-- 7. Grants (explicit; anon gets nothing)
------------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.clients, public.profiles, public.interest_rates, public.ledger_entries,
                public.audit_log, public.ledger_view, public.client_balances to authenticated;
grant insert (display_name, currency) on public.clients to authenticated;
grant update (display_name, is_active) on public.clients to authenticated;
grant insert (client_id, monthly_rate, effective_from) on public.interest_rates to authenticated;
grant insert (client_id, entry_type, amount, currency, value_date, interest_month, description, reverses_id)
  on public.ledger_entries to authenticated;
