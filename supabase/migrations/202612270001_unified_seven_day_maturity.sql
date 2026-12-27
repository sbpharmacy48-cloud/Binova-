-- VELTRIX unified 7-day investment maturity engine.
--
-- Rules enforced across ALL existing and future packages:
-- 1. Every investment plan and active/new user investment has exactly 7 days duration.
-- 2. Payout is calculated by ONE centralized database function using each plan's
--    configured payout rule (estimated_return % of principal when set; otherwise
--    daily_profit_percentage * 7).
-- 3. Active plans restore the committed 100% profit target (2x total payout,
--    e.g., $150 invested -> $300 total payout at 7-day maturity) without changing
--    existing package prices or daily_profit_percentage values.
-- 4. No daily 24-hour profit payouts. Full remaining payout (principal + remaining
--    profit minus any legacy already-credited profit) is credited once at maturity.
-- 5. Duplicate payouts are prevented via atomic row locking, a unique payout ledger
--    table (investment_maturity_payouts), and a partial unique transaction index.

-- -----------------------------------------------------------------------------
-- 1. Schema extensions for atomic maturity tracking
-- -----------------------------------------------------------------------------

alter table public.wallets
  add column if not exists total_invested numeric(28, 8) not null default 0 check (total_invested >= 0),
  add column if not exists active_investment numeric(28, 8) not null default 0 check (active_investment >= 0),
  add column if not exists pending_profit numeric(28, 8) not null default 0 check (pending_profit >= 0);

alter table public.wallet_history
  add column if not exists investment_id uuid references public.user_investments(id) on delete set null;

alter table public.user_investments
  add column if not exists daily_profit_percentage numeric(8, 5) not null default 0 check (daily_profit_percentage >= 0),
  add column if not exists pending_profit numeric(28, 8) not null default 0 check (pending_profit >= 0),
  add column if not exists last_profit_at timestamptz not null default now(),
  add column if not exists matured_at timestamptz,
  add column if not exists payout_amount numeric(28, 8) check (payout_amount is null or payout_amount >= 0),
  add column if not exists payout_transaction_id uuid references public.transactions(id) on delete set null;

create table if not exists public.investment_profit_credits (
  id uuid primary key default gen_random_uuid(),
  investment_id uuid not null references public.user_investments(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  wallet_id uuid not null references public.wallets(id) on delete restrict,
  period_start timestamptz not null,
  period_end timestamptz not null,
  amount numeric(28, 8) not null check (amount > 0),
  created_at timestamptz not null default now(),
  constraint investment_profit_credit_period check (period_end > period_start),
  constraint investment_profit_credit_once unique (investment_id, period_start)
);

alter table public.investment_profit_credits enable row level security;
drop policy if exists investment_profit_credits_select_own on public.investment_profit_credits;
create policy investment_profit_credits_select_own
  on public.investment_profit_credits
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.investment_profit_credits from public, anon, authenticated;
grant select on public.investment_profit_credits to authenticated;

create table if not exists public.investment_maturity_payouts (
  id uuid primary key default gen_random_uuid(),
  investment_id uuid not null unique references public.user_investments(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  wallet_id uuid not null references public.wallets(id) on delete restrict,
  principal_amount numeric(28, 8) not null default 0 check (principal_amount >= 0),
  expected_profit numeric(28, 8) not null default 0 check (expected_profit >= 0),
  already_credited_profit numeric(28, 8) not null default 0 check (already_credited_profit >= 0),
  remaining_profit_payout numeric(28, 8) not null default 0 check (remaining_profit_payout >= 0),
  total_payout numeric(28, 8) not null default 0 check (total_payout >= 0),
  matured_at timestamptz not null default now(),
  transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_investment_maturity_payouts_user_created
  on public.investment_maturity_payouts(user_id, created_at desc);

create index if not exists idx_user_investments_active_maturity
  on public.user_investments(end_date, id)
  where status = 'active';

create unique index if not exists idx_investment_maturity_tx_once
  on public.transactions(reference_id)
  where type = 'profit'
    and metadata->>'event' = 'maturity_payout'
    and reference_id is not null;

-- Lock down RLS and direct client writes on investment ledger tables.
alter table public.investment_maturity_payouts enable row level security;
drop policy if exists investment_maturity_payouts_select_own on public.investment_maturity_payouts;
create policy investment_maturity_payouts_select_own
  on public.investment_maturity_payouts
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

revoke insert, update, delete on public.investment_maturity_payouts from public, anon, authenticated;
grant select on public.investment_maturity_payouts to authenticated;

drop policy if exists user_insert_own on public.user_investments;
drop policy if exists user_update_own on public.user_investments;
revoke insert, update, delete on public.user_investments from public, anon, authenticated;
grant select on public.user_investments to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Enforce 7-day duration on ALL existing and future plans and investments
-- -----------------------------------------------------------------------------

update public.investment_plans
set duration_days = 7,
    updated_at = now()
where duration_days <> 7;

-- Restore committed 100% profit target (2x maturity payout) for active plans
-- without modifying package prices (minimum_deposit/maximum_deposit) or
-- daily_profit_percentage values.
update public.investment_plans
set estimated_return = 100.0000,
    return_label = '100% profit target',
    updated_at = now()
where status = 'active';

alter table public.investment_plans
  drop constraint if exists investment_plans_active_seven_days;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'investment_plans_always_seven_days'
      and conrelid = 'public.investment_plans'::regclass
  ) then
    alter table public.investment_plans
      add constraint investment_plans_always_seven_days
      check (duration_days = 7);
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Centralized maturity calculation helper (single source of truth)
-- -----------------------------------------------------------------------------

create or replace function public.calculate_investment_maturity(
  p_amount numeric,
  p_estimated_return numeric,
  p_daily_profit_percentage numeric,
  p_duration_days integer default 7
)
returns table (
  duration_days integer,
  profit_amount numeric(28, 8),
  total_payout numeric(28, 8)
)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_duration constant integer := 7;
  v_profit numeric(28, 8);
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'Investment amount must be greater than zero';
  end if;

  if p_estimated_return is not null then
    if p_estimated_return < 0 then
      raise exception 'Configured estimated_return cannot be negative';
    end if;
    v_profit := round(p_amount * p_estimated_return / 100, 8);
  else
    if p_daily_profit_percentage is null or p_daily_profit_percentage < 0 then
      raise exception 'Configured daily_profit_percentage cannot be negative';
    end if;
    v_profit := round(p_amount * p_daily_profit_percentage * v_duration / 100, 8);
  end if;

  return query
    select v_duration, v_profit, round(p_amount + v_profit, 8);
end;
$$;

revoke all on function public.calculate_investment_maturity(numeric, numeric, numeric, integer) from public, anon, authenticated;

-- Normalize all existing active/pending/processing investments to exact 7-day
-- maturity and aligned expected_return (preserving already-credited profit).
with recalculated as (
  select
    ui.id,
    ui.start_date + interval '7 days' as new_end_date,
    calc.profit_amount as new_expected_return
  from public.user_investments as ui
  join public.investment_plans as ip on ip.id = ui.plan_id
  cross join lateral public.calculate_investment_maturity(
    ui.amount,
    ip.estimated_return,
    coalesce(ui.daily_profit_percentage, ip.daily_profit_percentage),
    7
  ) as calc
  where ui.status in ('active', 'pending', 'processing')
)
update public.user_investments as ui
set end_date = r.new_end_date,
    expected_return = r.new_expected_return,
    updated_at = now()
from recalculated as r
where ui.id = r.id
  and (
    ui.end_date is distinct from r.new_end_date
    or ui.expected_return is distinct from r.new_expected_return
  );

-- Trigger ensures every new or active investment always matures exactly 7 days
-- after start_date.
create or replace function public.enforce_seven_day_investment_maturity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.start_date is null then
    new.start_date := now();
  end if;

  if tg_op = 'INSERT' or new.status in ('active', 'pending', 'processing') then
    new.end_date := new.start_date + interval '7 days';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_seven_day_investment_maturity() from public, anon, authenticated;

drop trigger if exists trg_enforce_seven_day_investment_maturity on public.user_investments;
create trigger trg_enforce_seven_day_investment_maturity
  before insert or update of start_date, end_date, status
  on public.user_investments
  for each row
  execute function public.enforce_seven_day_investment_maturity();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_investments_exact_seven_days'
      and conrelid = 'public.user_investments'::regclass
  ) then
    alter table public.user_investments
      add constraint user_investments_exact_seven_days
      check (
        status not in ('active', 'pending', 'processing')
        or end_date = start_date + interval '7 days'
      );
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 4. Investment activation RPC (immediate deduction, exact 7-day maturity)
-- -----------------------------------------------------------------------------

create or replace function public.activate_investment(p_plan_id uuid, p_amount numeric)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_row public.investment_plans%rowtype;
  wallet_row public.wallets%rowtype;
  v_calc record;
  v_started_at timestamptz := now();
  v_maturity_at timestamptz;
  investment_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into plan_row
  from public.investment_plans
  where id = p_plan_id and status = 'active';
  if not found then
    raise exception 'Investment plan is not active';
  end if;

  if p_amount is null
    or p_amount < plan_row.minimum_deposit
    or p_amount > plan_row.maximum_deposit
    or (
      p_amount = plan_row.maximum_deposit
      and exists (
        select 1
        from public.investment_plans as next_plan
        where next_plan.status = 'active'
          and next_plan.id <> plan_row.id
          and next_plan.minimum_deposit = p_amount
      )
    )
  then
    raise exception 'Amount is outside the plan range';
  end if;

  select * into v_calc
  from public.calculate_investment_maturity(
    p_amount,
    plan_row.estimated_return,
    plan_row.daily_profit_percentage,
    7
  );

  v_maturity_at := v_started_at + make_interval(days => v_calc.duration_days);

  select * into wallet_row
  from public.wallets
  where user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Wallet not found';
  end if;
  if wallet_row.main_balance < p_amount then
    raise exception 'Insufficient available balance';
  end if;

  update public.wallets
  set main_balance = main_balance - p_amount,
      locked_balance = locked_balance + p_amount,
      total_invested = total_invested + p_amount,
      active_investment = active_investment + p_amount,
      updated_at = now()
  where id = wallet_row.id;

  insert into public.user_investments (
    user_id, plan_id, amount, expected_return, daily_profit_percentage,
    start_date, end_date, last_profit_at, status
  ) values (
    auth.uid(), p_plan_id, p_amount, v_calc.profit_amount,
    plan_row.daily_profit_percentage, v_started_at, v_maturity_at,
    v_started_at, 'active'
  ) returning id into investment_id;

  insert into public.transactions (
    user_id, type, amount, currency, reference_id,
    balance_before, balance_after, description, metadata
  ) values (
    auth.uid(), 'investment', p_amount, 'USDT', investment_id,
    wallet_row.main_balance, wallet_row.main_balance - p_amount,
    'Investment activated',
    jsonb_build_object(
      'investment_id', investment_id,
      'plan_id', plan_row.id,
      'plan_name', plan_row.name,
      'duration_days', v_calc.duration_days,
      'start_date', v_started_at,
      'end_date', v_maturity_at,
      'expected_profit', v_calc.profit_amount,
      'expected_total_payout', v_calc.total_payout,
      'status', 'active'
    )
  );

  insert into public.wallet_history (
    user_id, wallet_id, investment_id, type, amount,
    balance_before, balance_after, description
  ) values (
    auth.uid(), wallet_row.id, investment_id, 'investment', p_amount,
    wallet_row.main_balance, wallet_row.main_balance - p_amount,
    'Investment activated'
  );

  perform public.create_notification(
    auth.uid(),
    'investment',
    'Investment activated',
    format('%s investment plan is now active and matures in 7 days.', plan_row.name),
    '/investment'
  );

  perform public.log_activity(
    auth.uid(),
    'investment',
    'Investment activated',
    'user_investment',
    investment_id,
    jsonb_build_object(
      'plan_id', plan_row.id,
      'duration_days', v_calc.duration_days,
      'maturity_at', v_maturity_at,
      'expected_profit', v_calc.profit_amount,
      'expected_total_payout', v_calc.total_payout
    )
  );

  return investment_id;
end;
$$;

grant execute on function public.activate_investment(uuid, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Centralized atomic maturity settlement engine (single payout per investment)
-- -----------------------------------------------------------------------------

create or replace function public.settle_matured_investment(p_investment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  investment_row record;
  wallet_row public.wallets%rowtype;
  v_calc record;
  v_expected_profit numeric(28, 8);
  v_already_credited_profit numeric(28, 8);
  v_principal_already_returned boolean;
  v_principal_to_return numeric(28, 8);
  v_remaining_profit numeric(28, 8);
  v_total_payout numeric(28, 8);
  v_payout_id uuid;
  v_transaction_id uuid;
  v_matured_at timestamptz := now();
begin
  -- Lock investment row exclusively; skip if already completed or locked.
  select ui.id, ui.user_id, ui.plan_id, ui.amount, ui.expected_return,
         ui.current_profit, ui.daily_profit_percentage, ui.start_date,
         ui.end_date, ui.status,
         ip.name as plan_name,
         ip.estimated_return as plan_estimated_return,
         ip.daily_profit_percentage as plan_daily_profit_percentage
  into investment_row
  from public.user_investments as ui
  join public.investment_plans as ip on ip.id = ui.plan_id
  where ui.id = p_investment_id
    and ui.status = 'active'
  for update of ui skip locked;

  if not found then
    return false;
  end if;

  if investment_row.end_date is null or investment_row.end_date > v_matured_at then
    return false;
  end if;

  -- Reconcile configured payout via the single centralized formula.
  select * into v_calc
  from public.calculate_investment_maturity(
    investment_row.amount,
    investment_row.plan_estimated_return,
    coalesce(investment_row.daily_profit_percentage, investment_row.plan_daily_profit_percentage),
    7
  );

  v_expected_profit := coalesce(investment_row.expected_return, v_calc.profit_amount);

  -- Subtract any legacy profit already credited before the lump-sum migration
  -- so users can never be double-paid.
  v_already_credited_profit := greatest(
    coalesce(investment_row.current_profit, 0),
    coalesce((
      select sum(ipc.amount)
      from public.investment_profit_credits as ipc
      where ipc.investment_id = investment_row.id
    ), 0)
  );

  v_principal_already_returned := exists (
    select 1
    from public.wallet_history as wh
    where wh.investment_id = investment_row.id
      and wh.type = 'adjustment'
      and wh.description = 'Investment principal returned'
  );

  v_principal_to_return := case
    when v_principal_already_returned then 0
    else investment_row.amount
  end;

  v_remaining_profit := round(greatest(v_expected_profit - v_already_credited_profit, 0), 8);
  v_total_payout := round(v_principal_to_return + v_remaining_profit, 8);

  select * into wallet_row
  from public.wallets as w
  where w.user_id = investment_row.user_id
  for update;

  if not found then
    raise exception 'Wallet not found for investment %', investment_row.id;
  end if;

  -- Idempotency barrier: guarantees at-most-once maturity payout per investment.
  insert into public.investment_maturity_payouts (
    investment_id, user_id, wallet_id,
    principal_amount, expected_profit, already_credited_profit,
    remaining_profit_payout, total_payout, matured_at
  ) values (
    investment_row.id, investment_row.user_id, wallet_row.id,
    v_principal_to_return, v_expected_profit, v_already_credited_profit,
    v_remaining_profit, v_total_payout, v_matured_at
  )
  on conflict (investment_id) do nothing
  returning id into v_payout_id;

  if v_payout_id is null then
    -- Already settled previously; ensure status reflects completion.
    update public.user_investments
    set status = 'completed',
        matured_at = coalesce(matured_at, v_matured_at),
        updated_at = now()
    where id = investment_row.id and status = 'active';
    return false;
  end if;

  if v_total_payout > 0 then
    update public.wallets as w
    set main_balance = w.main_balance + v_total_payout,
        total_profit = w.total_profit + v_remaining_profit,
        locked_balance = greatest(0, w.locked_balance - v_principal_to_return),
        active_investment = greatest(0, w.active_investment - v_principal_to_return),
        updated_at = now()
    where w.id = wallet_row.id;

    insert into public.transactions (
      user_id, type, amount, currency, reference_id,
      balance_before, balance_after, description, metadata
    ) values (
      investment_row.user_id, 'profit', v_total_payout, 'USDT', investment_row.id,
      wallet_row.main_balance, wallet_row.main_balance + v_total_payout,
      'Investment maturity payout',
      jsonb_build_object(
        'event', 'maturity_payout',
        'payout_id', v_payout_id,
        'investment_id', investment_row.id,
        'plan_name', investment_row.plan_name,
        'duration_days', 7,
        'start_date', investment_row.start_date,
        'end_date', investment_row.end_date,
        'principal_amount', v_principal_to_return,
        'profit_amount', v_remaining_profit,
        'already_credited_profit', v_already_credited_profit,
        'total_payout', v_total_payout,
        'status', 'completed'
      )
    ) returning id into v_transaction_id;

    insert into public.wallet_history (
      user_id, wallet_id, investment_id, type, amount,
      balance_before, balance_after, description
    ) values (
      investment_row.user_id, wallet_row.id, investment_row.id, 'profit',
      v_total_payout, wallet_row.main_balance, wallet_row.main_balance + v_total_payout,
      'Investment maturity payout'
    );

    update public.investment_maturity_payouts
    set transaction_id = v_transaction_id
    where id = v_payout_id;
  end if;

  update public.user_investments as ui
  set status = 'completed',
      current_profit = v_already_credited_profit + v_remaining_profit,
      last_profit_at = ui.end_date,
      matured_at = v_matured_at,
      payout_amount = v_total_payout,
      payout_transaction_id = v_transaction_id,
      updated_at = now()
  where ui.id = investment_row.id
    and ui.status = 'active';

  perform public.create_notification(
    investment_row.user_id,
    'investment',
    'Investment matured',
    format(
      'Your %s plan matured. %s USDT has been credited to your wallet.',
      investment_row.plan_name,
      round(v_total_payout, 2)
    ),
    '/wallet'
  );

  perform public.log_activity(
    investment_row.user_id,
    'investment',
    'Investment matured',
    'user_investment',
    investment_row.id,
    jsonb_build_object(
      'payout_id', v_payout_id,
      'transaction_id', v_transaction_id,
      'principal_amount', v_principal_to_return,
      'profit_amount', v_remaining_profit,
      'already_credited_profit', v_already_credited_profit,
      'total_payout', v_total_payout
    )
  );

  return true;
end;
$$;

revoke all on function public.settle_matured_investment(uuid) from public, anon, authenticated;

create or replace function public.process_investment_maturity()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_investment_id uuid;
  v_settled_count integer := 0;
begin
  for v_investment_id in
    select ui.id
    from public.user_investments as ui
    where ui.status = 'active'
      and ui.end_date is not null
      and ui.end_date <= now()
    order by ui.end_date asc, ui.id asc
  loop
    begin
      if public.settle_matured_investment(v_investment_id) then
        v_settled_count := v_settled_count + 1;
      end if;
    exception when others then
      raise warning 'Failed to settle matured investment %: %', v_investment_id, sqlerrm;
    end;
  end loop;

  return v_settled_count;
end;
$$;

revoke all on function public.process_investment_maturity() from public, anon, authenticated;

-- Legacy entry point delegates directly to the unified 7-day maturity engine.
create or replace function public.process_investment_profit()
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.process_investment_maturity();
end;
$$;

revoke all on function public.process_investment_profit() from public, anon, authenticated;
revoke execute on function public.accrue_investment_profit(uuid) from public, anon, authenticated;
revoke execute on function public.claim_profit() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Backend scheduler (pg_cron runs unified maturity engine every 5 minutes)
-- -----------------------------------------------------------------------------

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid
    from cron.job
    where jobname in ('binova-investment-profit', 'veltrix-investment-maturity')
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  perform cron.schedule(
    'veltrix-investment-maturity',
    '*/5 * * * *',
    'select public.process_investment_maturity();'
  );
exception when undefined_table then
  raise exception 'pg_cron must be enabled before installing the investment maturity scheduler';
end;
$$;
