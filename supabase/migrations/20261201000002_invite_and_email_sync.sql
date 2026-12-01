-- Enable self-service Boat QR co-owner joins, owner email lookup invites, and email sync on boat_members

alter table public.boat_members
  add column if not exists user_email text;

update public.boat_members bm
set user_email = u.email
from auth.users u
where u.id = bm.user_id
  and bm.user_email is null;

create or replace function public.sync_boat_member_email()
returns trigger
language plpgsql
security definer
as $$
begin
  if new.user_email is null then
    select email into new.user_email
    from auth.users
    where id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_boat_member_email on public.boat_members;
create trigger trg_sync_boat_member_email
  before insert or update on public.boat_members
  for each row execute function public.sync_boat_member_email();

-- Allow any authenticated user who scans a valid Boat QR link (?joinBoat=...) to join as co-owner
create or replace function public.join_boat_via_invite(target_boat_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (select 1 from public.boats where id = target_boat_id) then
    raise exception 'Boat not found';
  end if;

  select email into v_email from auth.users where id = v_user_id;

  insert into public.boat_members (boat_id, user_id, role, user_email)
  values (target_boat_id, v_user_id, 'owner', v_email)
  on conflict (boat_id, user_id) do update
    set user_email = coalesce(public.boat_members.user_email, excluded.user_email);
end;
$$;

grant execute on function public.join_boat_via_invite(uuid) to authenticated;

-- Allow an existing boat owner to add a co-owner by email directly in Settings
create or replace function public.add_boat_member_by_email(target_boat_id uuid, member_email text)
returns boolean
language plpgsql
security definer
as $$
declare
  v_target_user_id uuid;
  v_clean_email text := lower(trim(member_email));
begin
  if auth.uid() is null or not public.is_boat_owner(target_boat_id) then
    raise exception 'Only boat owners can add co-owners';
  end if;

  select id into v_target_user_id
  from auth.users
  where lower(email) = v_clean_email
  limit 1;

  if v_target_user_id is null then
    return false;
  end if;

  insert into public.boat_members (boat_id, user_id, role, user_email)
  values (target_boat_id, v_target_user_id, 'owner', v_clean_email)
  on conflict (boat_id, user_id) do update
    set user_email = coalesce(public.boat_members.user_email, excluded.user_email);

  return true;
end;
$$;

grant execute on function public.add_boat_member_by_email(uuid, text) to authenticated;
