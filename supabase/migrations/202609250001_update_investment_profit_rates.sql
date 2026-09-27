-- Increase daily investment profit rates for active plan tiers.
-- Values are percentages: 0.60 means 0.60% per 24-hour period.

update public.investment_plans
set daily_profit_percentage = case slug
  when 'starter' then 0.50000
  when 'explorer' then 0.60000
  when 'growth' then 0.70000
  when 'professional' then 0.80000
  when 'advanced' then 0.90000
  when 'premium' then 1.00000
  when 'elite' then 1.10000
  when 'sovereign' then 1.20000
end,
updated_at = now()
where slug in (
  'starter', 'explorer', 'growth', 'professional',
  'advanced', 'premium', 'elite', 'sovereign'
);