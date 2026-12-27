do $$
begin
  if exists (
    select 1 from public.investment_plans where slug = 'sovereign'
  ) and not exists (
    select 1 from public.investment_plans where slug = 'ultimate'
  ) then
    update public.investment_plans
    set slug = 'ultimate',
        name = 'Ultimate',
        updated_at = now()
    where slug = 'sovereign';
  end if;
end
$$;

do $$
declare
  missing_slugs text[];
begin
  select array_agg(package_row.slug)
  into missing_slugs
  from unnest(array[
    'starter', 'explorer', 'advanced', 'professional',
    'premium', 'elite', 'ultimate'
  ]) as package_row(slug)
  where not exists (
    select 1
    from public.investment_plans as plan
    where plan.slug = package_row.slug
  );

  if missing_slugs is not null then
    raise exception 'Cannot configure investment packages; missing plan rows: %', missing_slugs;
  end if;
end
$$;

update public.investment_plans
set status = 'inactive',
    updated_at = now()
where status = 'active'
  and slug not in (
    'starter', 'explorer', 'advanced', 'professional',
    'premium', 'elite', 'ultimate'
  );

update public.investment_plans
set name = case slug
      when 'starter' then 'Starter'
      when 'explorer' then 'Explorer'
      when 'advanced' then 'Advanced'
      when 'professional' then 'Professional'
      when 'premium' then 'Premium'
      when 'elite' then 'Elite'
      when 'ultimate' then 'Ultimate'
    end,
    minimum_deposit = case slug
      when 'starter' then 150
      when 'explorer' then 500
      when 'advanced' then 1000
      when 'professional' then 2000
      when 'premium' then 3000
      when 'elite' then 4000
      when 'ultimate' then 4500
    end,
    maximum_deposit = case slug
      when 'starter' then 500
      when 'explorer' then 1000
      when 'advanced' then 2000
      when 'professional' then 3000
      when 'premium' then 4000
      when 'elite' then 4500
      when 'ultimate' then 5000
    end,
    duration_days = 7,
    estimated_return = null,
    return_label = 'Calculated from configured daily rate over 7 days; estimate only',
    status = 'active',
    display_order = case slug
      when 'starter' then 1
      when 'explorer' then 2
      when 'advanced' then 3
      when 'professional' then 4
      when 'premium' then 5
      when 'elite' then 6
      when 'ultimate' then 7
    end,
    description = case
      when slug = 'ultimate' then 'The highest allocation tier with a defined seven-day horizon.'
      else description
    end,
    updated_at = now()
where slug in (
  'starter', 'explorer', 'advanced', 'professional',
  'premium', 'elite', 'ultimate'
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'investment_plans_active_minimum_150'
      and conrelid = 'public.investment_plans'::regclass
  ) then
    alter table public.investment_plans
      add constraint investment_plans_active_minimum_150
      check (status <> 'active' or minimum_deposit >= 150);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'investment_plans_active_valid_range'
      and conrelid = 'public.investment_plans'::regclass
  ) then
    alter table public.investment_plans
      add constraint investment_plans_active_valid_range
      check (status <> 'active' or minimum_deposit < maximum_deposit);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'investment_plans_active_seven_days'
      and conrelid = 'public.investment_plans'::regclass
  ) then
    alter table public.investment_plans
      add constraint investment_plans_active_seven_days
      check (status <> 'active' or duration_days = 7);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'investment_plans_active_ranges_nonoverlap'
      and conrelid = 'public.investment_plans'::regclass
  ) then
    alter table public.investment_plans
      add constraint investment_plans_active_ranges_nonoverlap
      exclude using gist (
        (numrange(minimum_deposit, maximum_deposit, '[)')) with &&
      )
      where (status = 'active');
  end if;
end
$$;

create unique index if not exists investment_plans_active_display_order_unique
  on public.investment_plans (display_order)
  where status = 'active';

do $$
begin
  if (
    select count(*)
    from public.investment_plans
    where status = 'active'
  ) <> 7 then
    raise exception 'Expected exactly seven active investment packages after reconfiguration';
  end if;
end
$$;

create or replace function public.activate_investment(p_plan_id uuid, p_amount numeric)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_row public.investment_plans%rowtype;
  wallet_row public.wallets%rowtype;
  investment_id uuid;
  expected_profit numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;

  select * into plan_row
  from public.investment_plans
  where id = p_plan_id and status = 'active';
  if not found then raise exception 'Investment plan is not active'; end if;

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

  select * into wallet_row
  from public.wallets
  where user_id = auth.uid()
  for update;
  if not found then raise exception 'Wallet not found'; end if;
  if wallet_row.main_balance < p_amount then raise exception 'Insufficient available balance'; end if;

  expected_profit := round(
    p_amount * plan_row.daily_profit_percentage * plan_row.duration_days / 100,
    8
  );

  update public.wallets
  set main_balance = main_balance - p_amount,
      locked_balance = locked_balance + p_amount,
      total_invested = total_invested + p_amount,
      active_investment = active_investment + p_amount,
      updated_at = now()
  where id = wallet_row.id;

  insert into public.user_investments (
    user_id, plan_id, amount, expected_return, daily_profit_percentage,
    start_date, end_date, status
  ) values (
    auth.uid(), p_plan_id, p_amount, expected_profit,
    plan_row.daily_profit_percentage, now(),
    now() + make_interval(days => plan_row.duration_days), 'active'
  ) returning id into investment_id;

  insert into public.transactions (
    user_id, type, amount, currency, reference_id,
    balance_before, balance_after, description
  ) values (
    auth.uid(), 'investment', p_amount, 'USDT', investment_id,
    wallet_row.main_balance, wallet_row.main_balance - p_amount,
    'Investment activated'
  );

  insert into public.wallet_history (
    user_id, wallet_id, type, amount,
    balance_before, balance_after, description
  ) values (
    auth.uid(), wallet_row.id, 'investment', p_amount,
    wallet_row.main_balance, wallet_row.main_balance - p_amount,
    'Investment activated'
  );

  perform public.create_notification(
    auth.uid(), 'investment', 'Investment activated',
    format('%s investment plan is now active.', plan_row.name), '/investment'
  );
  perform public.log_activity(
    auth.uid(), 'investment', 'Investment activated',
    'user_investment', investment_id
  );

  return investment_id;
end;
$$;

grant execute on function public.activate_investment(uuid, numeric) to authenticated;
