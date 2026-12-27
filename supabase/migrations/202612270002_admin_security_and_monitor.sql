-- VELTRIX admin security hardening & maturity payout monitor.
--
-- Replaces the legacy hardcoded plaintext admin password with a bcrypt-hashed
-- secret stored in a private table, adds server-side brute-force lockout, and
-- provides an admin-only maturity scheduler & payout integrity monitor RPC.
--
-- IMPORTANT: After running this migration, set your strong admin access password
-- once from the Supabase SQL Editor (minimum 12 characters):
--   SELECT public.admin_set_access_password('YourStrongUniquePasswordHere!');

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Private hashed admin secret & server-side attempt tracking (no client access)
-- -----------------------------------------------------------------------------

create table if not exists public.admin_access_secrets (
  id boolean primary key default true check (id = true),
  password_hash text not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.admin_access_secrets enable row level security;
revoke all on public.admin_access_secrets from public, anon, authenticated;

create table if not exists public.admin_verification_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  last_attempt_at timestamptz not null default now()
);

alter table public.admin_verification_attempts enable row level security;
revoke all on public.admin_verification_attempts from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Password setter (SQL Editor / service_role only - never callable by clients)
-- -----------------------------------------------------------------------------

create or replace function public.admin_set_access_password(p_new_password text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean text := coalesce(trim(p_new_password), '');
begin
  if length(v_clean) < 12 then
    raise exception 'Admin access password must be at least 12 characters long';
  end if;

  insert into public.admin_access_secrets (id, password_hash, updated_by, updated_at)
  values (true, crypt(v_clean, gen_salt('bf', 12)), auth.uid(), now())
  on conflict (id) do update set
    password_hash = excluded.password_hash,
    updated_by = excluded.updated_by,
    updated_at = now();

  -- Clear any stale lockouts when rotating the password.
  delete from public.admin_verification_attempts;

  return true;
end;
$$;

revoke all on function public.admin_set_access_password(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Server-side verification status & bcrypt check with 5-attempt / 15-min lockout
-- -----------------------------------------------------------------------------

create or replace function public.admin_get_verification_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_configured boolean;
  v_attempt public.admin_verification_attempts%rowtype;
  v_locked_until timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select exists (select 1 from public.admin_access_secrets where id = true)
  into v_configured;

  select * into v_attempt
  from public.admin_verification_attempts
  where user_id = auth.uid();

  v_locked_until := case
    when v_attempt.locked_until is not null and v_attempt.locked_until > now()
      then v_attempt.locked_until
    else null
  end;

  return jsonb_build_object(
    'configured', v_configured,
    'failed_attempts', case
      when v_locked_until is not null then 5
      when v_attempt.locked_until is not null and v_attempt.locked_until <= now() then 0
      else coalesce(v_attempt.failed_attempts, 0)
    end,
    'max_attempts', 5,
    'locked_until', v_locked_until
  );
end;
$$;

revoke all on function public.admin_get_verification_status() from public, anon;
grant execute on function public.admin_get_verification_status() to authenticated;

-- Remove legacy 1-argument overload so PostgREST/RPC calls with only
-- p_password never hit an ambiguous candidate function error.
drop function if exists public.admin_verify_access_password(text);

create or replace function public.admin_verify_access_password(
  p_password text,
  p_metadata jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_secret_hash text;
  v_attempt public.admin_verification_attempts%rowtype;
  v_password_matches boolean := false;
  v_next_attempts integer;
  v_next_lock timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select password_hash into v_secret_hash
  from public.admin_access_secrets
  where id = true;

  if v_secret_hash is null then
    insert into public.activity_logs(user_id, action, entity_type, description, metadata)
    values (
      auth.uid(),
      'security_event',
      'admin_verification',
      'Admin verification attempted while secret is not configured',
      coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('success', false, 'reason', 'secret_not_configured')
    );
    raise exception 'Admin access password is not configured. Run public.admin_set_access_password in Supabase SQL Editor.';
  end if;

  insert into public.admin_verification_attempts (user_id, failed_attempts, locked_until, last_attempt_at)
  values (auth.uid(), 0, null, now())
  on conflict (user_id) do nothing;

  select * into v_attempt
  from public.admin_verification_attempts
  where user_id = auth.uid()
  for update;

  if v_attempt.locked_until is not null and v_attempt.locked_until > now() then
    insert into public.activity_logs(user_id, action, entity_type, description, metadata)
    values (
      auth.uid(),
      'security_event',
      'admin_verification',
      'Admin verification blocked by server lockout',
      coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('success', false, 'locked_until', v_attempt.locked_until)
    );
    return false;
  end if;

  -- Reset counter if a previous lockout has expired.
  if v_attempt.locked_until is not null and v_attempt.locked_until <= now() then
    v_attempt.failed_attempts := 0;
  end if;

  v_password_matches := coalesce(p_password, '') <> ''
    and crypt(p_password, v_secret_hash) = v_secret_hash;

  if v_password_matches then
    update public.admin_verification_attempts
    set failed_attempts = 0,
        locked_until = null,
        last_attempt_at = now()
    where user_id = auth.uid();
  else
    v_next_attempts := v_attempt.failed_attempts + 1;
    v_next_lock := case
      when v_next_attempts >= 5 then now() + interval '15 minutes'
      else null
    end;

    update public.admin_verification_attempts
    set failed_attempts = v_next_attempts,
        locked_until = v_next_lock,
        last_attempt_at = now()
    where user_id = auth.uid();
  end if;

  insert into public.activity_logs(user_id, action, entity_type, description, metadata)
  values (
    auth.uid(),
    'security_event',
    'admin_verification',
    case when v_password_matches then 'Admin verification succeeded' else 'Admin verification failed' end,
    coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'success', v_password_matches,
      'locked_until', v_next_lock
    )
  );

  return v_password_matches;
end;
$$;

revoke all on function public.admin_verify_access_password(text, jsonb) from public, anon;
grant execute on function public.admin_verify_access_password(text, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Admin maturity scheduler & payout integrity monitor RPC
-- -----------------------------------------------------------------------------

create or replace function public.admin_maturity_monitor()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_scheduler jsonb := jsonb_build_object('available', false, 'job_active', false, 'schedule', null, 'recent_runs', '[]'::jsonb);
  v_job_id bigint;
  v_job_active boolean;
  v_job_schedule text;
  v_recent_runs jsonb;
  v_summary jsonb;
  v_upcoming jsonb;
  v_payouts jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  begin
    select j.jobid, j.active, j.schedule
    into v_job_id, v_job_active, v_job_schedule
    from cron.job as j
    where j.jobname = 'veltrix-investment-maturity'
    order by j.jobid desc
    limit 1;

    if v_job_id is not null then
      select coalesce(jsonb_agg(to_jsonb(r) order by r.start_time desc), '[]'::jsonb)
      into v_recent_runs
      from (
        select d.status, d.return_message, d.start_time, d.end_time
        from cron.job_run_details as d
        where d.jobid = v_job_id
        order by d.start_time desc
        limit 5
      ) as r;

      v_scheduler := jsonb_build_object(
        'available', true,
        'job_active', coalesce(v_job_active, false),
        'schedule', v_job_schedule,
        'recent_runs', coalesce(v_recent_runs, '[]'::jsonb)
      );
    else
      v_scheduler := jsonb_build_object(
        'available', true,
        'job_active', false,
        'schedule', null,
        'recent_runs', '[]'::jsonb
      );
    end if;
  exception when undefined_table or insufficient_privilege or invalid_schema_name then
    v_scheduler := jsonb_build_object('available', false, 'job_active', false, 'schedule', null, 'recent_runs', '[]'::jsonb);
  end;

  select jsonb_build_object(
    'active_count', (select count(*) from public.user_investments where status = 'active'),
    'overdue_count', (select count(*) from public.user_investments where status = 'active' and end_date is not null and end_date <= now()),
    'completed_count', (select count(*) from public.user_investments where status = 'completed'),
    'active_principal', coalesce((select sum(amount) from public.user_investments where status = 'active'), 0),
    'upcoming_liability', coalesce((select sum(amount + coalesce(expected_return, 0)) from public.user_investments where status = 'active'), 0),
    'settled_payout_total', coalesce((select sum(total_payout) from public.investment_maturity_payouts), 0),
    'duplicate_payout_count', (
      select count(*)
      from (
        select reference_id
        from public.transactions
        where type = 'profit'
          and metadata->>'event' = 'maturity_payout'
          and reference_id is not null
        group by reference_id
        having count(*) > 1
      ) as dupes
    )
  ) into v_summary;

  select coalesce(jsonb_agg(to_jsonb(u) order by u.end_date asc nulls last), '[]'::jsonb)
  into v_upcoming
  from (
    select
      ui.id,
      p.email,
      ip.name as plan_name,
      ui.amount,
      coalesce(ui.expected_return, 0) as expected_profit,
      ui.amount + coalesce(ui.expected_return, 0) as total_payout,
      ui.start_date,
      ui.end_date,
      (ui.end_date is not null and ui.end_date <= now()) as is_overdue,
      ui.status
    from public.user_investments as ui
    join public.profiles as p on p.id = ui.user_id
    join public.investment_plans as ip on ip.id = ui.plan_id
    where ui.status = 'active'
    order by ui.end_date asc nulls last
    limit 25
  ) as u;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.matured_at desc), '[]'::jsonb)
  into v_payouts
  from (
    select
      imp.id,
      imp.investment_id,
      p.email,
      ip.name as plan_name,
      imp.principal_amount,
      imp.remaining_profit_payout,
      imp.already_credited_profit,
      imp.total_payout,
      imp.matured_at,
      imp.transaction_id
    from public.investment_maturity_payouts as imp
    join public.profiles as p on p.id = imp.user_id
    join public.user_investments as ui on ui.id = imp.investment_id
    join public.investment_plans as ip on ip.id = ui.plan_id
    order by imp.matured_at desc
    limit 25
  ) as m;

  return jsonb_build_object(
    'summary', v_summary,
    'scheduler', v_scheduler,
    'upcoming_maturities', v_upcoming,
    'recent_payouts', v_payouts
  );
end;
$$;

revoke all on function public.admin_maturity_monitor() from public, anon;
grant execute on function public.admin_maturity_monitor() to authenticated;
