update public.investment_plans
set minimum_deposit = case
      when slug = 'explorer' then 100
      else minimum_deposit
    end,
    maximum_deposit = case
      when slug = 'starter' then 99
      else maximum_deposit
    end,
    daily_profit_percentage = case
      when slug = 'starter' then 3.00000
      when slug = 'explorer' then 4.00000
      else 6.00000
    end,
    duration_days = case
      when slug = 'starter' then 34
      when slug = 'explorer' then 25
      else 17
    end,
    estimated_return = 100.0000,
    return_label = '100% profit target',
    updated_at = now()
where status = 'active'
  and slug in (
    'starter', 'explorer', 'growth', 'professional',
    'advanced', 'premium', 'elite', 'sovereign'
  );