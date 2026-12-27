update public.notifications
set title = 'Welcome to Veltrix',
    message = 'Your Veltrix account is ready to configure.'
where title = 'Welcome to Binova'
  and message = 'Your Binova account is ready to configure.';

create or replace function public.generate_username(preferred_username text default null, source_email text default null)
returns citext
language plpgsql
security definer
set search_path = public
as $$
declare
  base_name text;
  candidate text;
  suffix integer := 0;
begin
  base_name := lower(regexp_replace(coalesce(preferred_username, ''), '[^a-z0-9_]', '', 'g'));
  if length(base_name) < 3 then
    base_name := lower(regexp_replace(split_part(coalesce(source_email, 'veltrix_user'), '@', 1), '[^a-z0-9_]', '', 'g'));
  end if;
  if length(base_name) < 3 then base_name := 'veltrix_user'; end if;
  base_name := left(base_name, 24);
  candidate := base_name;
  while exists (select 1 from public.profiles where username = candidate::citext) loop
    suffix := suffix + 1;
    candidate := left(base_name, greatest(3, 24 - length(suffix::text) - 1)) || '_' || suffix::text;
  end loop;
  return candidate::citext;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.create_profile_for_user(new.id, new.email::citext, coalesce(new.raw_user_meta_data, '{}'::jsonb), new.email_confirmed_at is not null);
    perform public.create_wallet_for_user(new.id);
    insert into public.user_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  exception when others then
    raise warning 'Veltrix account bootstrap failed for %: %', new.id, sqlerrm;
  end;

  begin
    insert into public.referrals (referral_code, parent_user_id, child_user_id)
    select parent.referral_code, parent.id, child.id
    from public.profiles child
    join public.profiles parent on parent.id = child.referred_by
    where child.id = new.id
    on conflict (child_user_id) do nothing;
  exception when others then
    raise warning 'Veltrix referral creation failed for %: %', new.id, sqlerrm;
  end;

  begin
    perform public.log_activity(new.id, 'register', 'Account created');
  exception when others then
    raise warning 'Veltrix activity log failed for %: %', new.id, sqlerrm;
  end;

  begin
    perform public.create_notification(new.id, 'system', 'Welcome to Veltrix', 'Your Veltrix account is ready to configure.');
  exception when others then
    raise warning 'Veltrix notification failed for %: %', new.id, sqlerrm;
  end;

  return new;
exception when others then
  raise warning 'Veltrix signup trigger completed with warning for %: %', new.id, sqlerrm;
  return new;
end;
$$;
