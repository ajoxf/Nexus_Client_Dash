-- Clients see interest accrued on their own account (owner's decision, 16 Dec 2026), which is worked out from their
-- rate, so a client may now read their OWN rate rows. Never another client's; staff still read all.
drop policy rates_read on public.interest_rates;
create policy rates_read on public.interest_rates for select to authenticated using (private.can_read_client(client_id));
