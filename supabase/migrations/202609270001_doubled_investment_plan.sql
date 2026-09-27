alter table public.user_investments
  add column if not exists daily_profit_percentage numeric(8, 5);

update public.user_investments as ui
set daily_profit_percentage = ip.daily_profit_percentage
from public.investment_plans as ip
where ip.id = ui.plan_id
  and ui.daily_profit_percentage is null;

alter table public.user_investments
  alter column daily_profit_percentage set not null;

update public.investment_plans
set minimum_deposit = case when slug = 'starter' then 1 else minimum_deposit end,
    duration_days = 34,
    daily_profit_percentage = 3.00000,
    estimated_return = 100.0000,
    return_label = '100% profit target',
    updated_at = now()
where status = 'active';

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
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into plan_row from public.investment_plans where id = p_plan_id and status = 'active';
  if not found then raise exception 'Investment plan is not active'; end if;
  if p_amount < plan_row.minimum_deposit or p_amount > plan_row.maximum_deposit then raise exception 'Amount is outside the plan range'; end if;
  select * into wallet_row from public.wallets where user_id = auth.uid() for update;
  if wallet_row.main_balance < p_amount then raise exception 'Insufficient available balance'; end if;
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
    auth.uid(), p_plan_id, p_amount, p_amount, plan_row.daily_profit_percentage,
    now(), now() + make_interval(days => plan_row.duration_days), 'active'
  ) returning id into investment_id;
  insert into public.transactions (
    user_id, type, amount, currency, reference_id,
    balance_before, balance_after, description
  ) values (
    auth.uid(), 'investment', p_amount, 'USDT', investment_id,
    wallet_row.main_balance, wallet_row.main_balance - p_amount, 'Investment activated'
  );
  insert into public.wallet_history (
    user_id, wallet_id, type, amount,
    balance_before, balance_after, description
  ) values (
    auth.uid(), wallet_row.id, 'investment', p_amount,
    wallet_row.main_balance, wallet_row.main_balance - p_amount,
    'Investment activated'
  );
  perform public.create_notification(auth.uid(), 'investment', 'Investment activated', format('%s investment plan is now active.', plan_row.name), '/investment');
  perform public.log_activity(auth.uid(), 'investment', 'Investment activated', 'user_investment', investment_id);
  return investment_id;
end;
$$;

grant execute on function public.activate_investment(uuid, numeric) to authenticated;

create or replace function public.process_investment_profit()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_investment_id uuid;
  investment_row record;
  wallet_row public.wallets%rowtype;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_credit_amount numeric;
  v_remaining_profit numeric;
  v_credit_id uuid;
  v_processed_count integer := 0;
  v_transaction_id uuid;
begin
  for v_investment_id in
    select ui.id
    from public.user_investments as ui
    where ui.status = 'active'
    order by ui.end_date nulls last, ui.id
  loop
    select ui.id, ui.user_id, ui.amount, ui.expected_return, ui.current_profit,
           ui.last_profit_at, ui.end_date, ui.daily_profit_percentage
    into investment_row
    from public.user_investments as ui
    where ui.id = v_investment_id and ui.status = 'active'
    for update;

    if not found then continue; end if;

    v_period_start := investment_row.last_profit_at;
    v_remaining_profit := greatest(
      coalesce(investment_row.expected_return, investment_row.amount)
        - investment_row.current_profit
        - coalesce((
          select sum(ipc.amount)
          from public.investment_profit_credits as ipc
          where ipc.investment_id = investment_row.id
            and ipc.period_start >= investment_row.last_profit_at
        ), 0),
      0
    );

    while v_period_start + interval '24 hours' <= least(now(), investment_row.end_date)
      and v_remaining_profit > 0
    loop
      v_period_end := v_period_start + interval '24 hours';
      v_credit_amount := round(least(
        v_remaining_profit,
        investment_row.amount * investment_row.daily_profit_percentage / 100
      ), 8);

      if v_credit_amount > 0 then
        select * into wallet_row
        from public.wallets as w
        where w.user_id = investment_row.user_id
        for update;

        if not found then
          raise exception 'Wallet not found for investment %', investment_row.id;
        end if;

        insert into public.investment_profit_credits (
          investment_id, user_id, wallet_id, period_start, period_end, amount
        ) values (
          investment_row.id, investment_row.user_id, wallet_row.id,
          v_period_start, v_period_end, v_credit_amount
        )
        on conflict on constraint investment_profit_credit_once do nothing
        returning id into v_credit_id;

        if v_credit_id is not null then
          update public.wallets as w
          set main_balance = w.main_balance + v_credit_amount,
              total_profit = w.total_profit + v_credit_amount,
              updated_at = now()
          where w.id = wallet_row.id;

          insert into public.transactions (
            user_id, type, amount, currency, reference_id,
            balance_before, balance_after, description, metadata
          ) values (
            investment_row.user_id, 'profit', v_credit_amount, 'USDT', v_credit_id,
            wallet_row.main_balance, wallet_row.main_balance + v_credit_amount,
            'Daily investment profit',
            jsonb_build_object(
              'investment_id', investment_row.id,
              'period_start', v_period_start,
              'period_end', v_period_end
            )
          ) returning id into v_transaction_id;

          insert into public.wallet_history (
            user_id, wallet_id, investment_id, type, amount,
            balance_before, balance_after, description
          ) values (
            investment_row.user_id, wallet_row.id, investment_row.id, 'profit',
            v_credit_amount, wallet_row.main_balance,
            wallet_row.main_balance + v_credit_amount,
            'Daily investment profit'
          );

          perform public.create_notification(
            investment_row.user_id,
            'investment',
            'Daily profit credited',
            format('%s USDT profit was credited to your wallet.', round(v_credit_amount, 8)),
            '/wallet'
          );

          perform public.log_activity(
            investment_row.user_id,
            'investment',
            'Daily profit credited',
            'user_investment',
            investment_row.id,
            jsonb_build_object('transaction_id', v_transaction_id, 'credit_id', v_credit_id)
          );

          v_processed_count := v_processed_count + 1;
          v_remaining_profit := v_remaining_profit - v_credit_amount;
        end if;
      end if;

      v_period_start := v_period_end;
    end loop;

    update public.user_investments as ui
    set last_profit_at = v_period_start,
        current_profit = ui.current_profit + coalesce(
          (select sum(ipc.amount) from public.investment_profit_credits as ipc
           where ipc.investment_id = investment_row.id
             and ipc.period_start >= investment_row.last_profit_at), 0
        ),
        updated_at = now()
    where ui.id = investment_row.id
      and ui.last_profit_at < v_period_start;

    if investment_row.end_date <= now() then
      if not exists (
        select 1
        from public.wallet_history as wh
        where wh.investment_id = investment_row.id
          and wh.type = 'adjustment'
          and wh.description = 'Investment principal returned'
      ) then
        select * into wallet_row
        from public.wallets as w
        where w.user_id = investment_row.user_id
        for update;

        if not found then
          raise exception 'Wallet not found for investment %', investment_row.id;
        end if;

        update public.wallets as w
        set main_balance = w.main_balance + investment_row.amount,
            locked_balance = greatest(0, w.locked_balance - investment_row.amount),
            active_investment = greatest(0, w.active_investment - investment_row.amount),
            updated_at = now()
        where w.id = wallet_row.id;

        insert into public.transactions (
          user_id, type, amount, currency, reference_id,
          balance_before, balance_after, description, metadata
        ) values (
          investment_row.user_id, 'adjustment', investment_row.amount, 'USDT', investment_row.id,
          wallet_row.main_balance, wallet_row.main_balance + investment_row.amount,
          'Investment principal returned',
          jsonb_build_object('investment_id', investment_row.id, 'event', 'maturity')
        );

        insert into public.wallet_history (
          user_id, wallet_id, investment_id, type, amount,
          balance_before, balance_after, description
        ) values (
          investment_row.user_id, wallet_row.id, investment_row.id, 'adjustment',
          investment_row.amount, wallet_row.main_balance,
          wallet_row.main_balance + investment_row.amount,
          'Investment principal returned'
        );
      end if;

      update public.user_investments as ui
      set status = 'completed', updated_at = now()
      where ui.id = investment_row.id and ui.status = 'active';
    end if;
  end loop;

  return v_processed_count;
end;
$$;

revoke all on function public.process_investment_profit() from public, anon, authenticated;