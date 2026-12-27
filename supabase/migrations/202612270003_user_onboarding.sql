-- VELTRIX per-user first-time onboarding persistence.
-- Stores onboarding status on public.user_settings so progress syncs across
-- devices, survives refreshes/logouts, and stays strictly isolated per user
-- via existing RLS policies (user_id = auth.uid()).

alter table public.user_settings
  add column if not exists onboarding_status text not null default 'pending',
  add column if not exists onboarding_completed_at timestamptz,
  add column if not exists onboarding_updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_settings_onboarding_status_check'
      and conrelid = 'public.user_settings'::regclass
  ) then
    alter table public.user_settings
      add constraint user_settings_onboarding_status_check
      check (onboarding_status in ('pending', 'skipped', 'completed'));
  end if;
end
$$;

alter table public.user_settings enable row level security;

drop policy if exists user_select_own on public.user_settings;
create policy user_select_own
  on public.user_settings
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists user_insert_own on public.user_settings;
create policy user_insert_own
  on public.user_settings
  for insert to authenticated
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists user_update_own on public.user_settings;
create policy user_update_own
  on public.user_settings
  for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

grant select, insert, update on public.user_settings to authenticated;
