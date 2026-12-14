-- Wicketline Phase 2 schema. Run once in the SQL editor of the dedicated
-- "wicketline" Supabase project (ap-south-1, Siam org, aimanuddin003
-- account). Every object is wl_-prefixed.
-- Free tier friendly: entity state stored as jsonb, RLS on every table.
create extension if not exists pgcrypto;

create table if not exists public.wl_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text, display_name text, created_at timestamptz default now()
);
create table if not exists public.wl_teams (
  id text primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  state jsonb not null, updated_at timestamptz default now()
);
create table if not exists public.wl_tournaments (
  id text primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  slug text unique, is_public boolean default true,
  state jsonb not null, updated_at timestamptz default now()
);
create table if not exists public.wl_matches (
  id text primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  tournament_id text, slug text unique, is_public boolean default true,
  state jsonb not null, -- { match, teams: [Team, Team] } snapshot for public page
  scorer_id uuid, scorer_name text, lock_expires_at timestamptz,
  updated_at timestamptz default now()
);
create table if not exists public.wl_match_members (
  match_id text not null references public.wl_matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('scorer','viewer')),
  created_at timestamptz default now(), primary key (match_id, user_id)
);
create table if not exists public.wl_match_invites (
  code text primary key, match_id text not null references public.wl_matches(id) on delete cascade,
  role text not null check (role in ('scorer','viewer')),
  created_by uuid not null, expires_at timestamptz default now() + interval '7 days',
  created_at timestamptz default now()
);

alter table public.wl_profiles enable row level security;
alter table public.wl_teams enable row level security;
alter table public.wl_tournaments enable row level security;
alter table public.wl_matches enable row level security;
alter table public.wl_match_members enable row level security;
alter table public.wl_match_invites enable row level security;


-- RLS helpers (security definer = bypass RLS inside, prevents the
-- wl_matches <-> wl_match_members policy infinite recursion 42P17).
create or replace function public.wl_is_match_owner(p_match text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from wl_matches m where m.id = p_match and m.owner_id = auth.uid());
$$;
create or replace function public.wl_is_match_member(p_match text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from wl_match_members mm
    where mm.match_id = p_match and mm.user_id = auth.uid());
$$;
create or replace function public.wl_is_match_scorer(p_match text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from wl_match_members mm
    where mm.match_id = p_match and mm.user_id = auth.uid() and mm.role = 'scorer');
$$;

-- profiles: own row only
drop policy if exists wl_profiles_own on public.wl_profiles;
create policy wl_profiles_own on public.wl_profiles for all
  using (auth.uid() = id) with check (auth.uid() = id);
-- teams: owner only
drop policy if exists wl_teams_owner on public.wl_teams;
create policy wl_teams_owner on public.wl_teams for all
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
-- tournaments: public read when published, owner write
drop policy if exists wl_tournaments_public_read on public.wl_tournaments;
create policy wl_tournaments_public_read on public.wl_tournaments for select
  using (is_public or auth.uid() = owner_id);
drop policy if exists wl_tournaments_owner_write on public.wl_tournaments;
create policy wl_tournaments_owner_write on public.wl_tournaments for insert
  with check (auth.uid() = owner_id);
drop policy if exists wl_tournaments_owner_update on public.wl_tournaments;
create policy wl_tournaments_owner_update on public.wl_tournaments for update
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists wl_tournaments_owner_delete on public.wl_tournaments;
create policy wl_tournaments_owner_delete on public.wl_tournaments for delete
  using (auth.uid() = owner_id);
-- matches: public read when published; owner + members read; owner write;
-- appointed scorer may update state (scoring) but not ownership columns via app code.
drop policy if exists wl_matches_read on public.wl_matches;
create policy wl_matches_read on public.wl_matches for select using (
  is_public or auth.uid() = owner_id or public.wl_is_match_member(wl_matches.id));
drop policy if exists wl_matches_owner_insert on public.wl_matches;
create policy wl_matches_owner_insert on public.wl_matches for insert
  with check (auth.uid() = owner_id);
drop policy if exists wl_matches_update on public.wl_matches;
create policy wl_matches_update on public.wl_matches for update using (
  auth.uid() = owner_id or public.wl_is_match_scorer(wl_matches.id))
  with check (true);
drop policy if exists wl_matches_owner_delete on public.wl_matches;
create policy wl_matches_owner_delete on public.wl_matches for delete
  using (auth.uid() = owner_id);
-- members: owner manages; member can see own membership
drop policy if exists wl_members_read on public.wl_match_members;
create policy wl_members_read on public.wl_match_members for select using (
  auth.uid() = user_id or public.wl_is_match_owner(match_id));
drop policy if exists wl_members_owner_write on public.wl_match_members;
create policy wl_members_owner_write on public.wl_match_members for all using (
  public.wl_is_match_owner(match_id))
  with check (public.wl_is_match_owner(match_id));
-- invites: owner creates/reads; redemption goes through RPC below
drop policy if exists wl_invites_owner on public.wl_match_invites;
create policy wl_invites_owner on public.wl_match_invites for all using (
  public.wl_is_match_owner(match_id))
  with check (public.wl_is_match_owner(match_id));

-- Scorer lock: atomic claim. Only owner or appointed scorer may claim.
create or replace function public.wl_claim_scorer(p_match text, p_name text)
returns table (claimed boolean, holder text) language plpgsql security definer
set search_path = public as $$
declare v_owner uuid; v_role text; v_scorer uuid; v_name text; v_exp timestamptz;
begin
  select owner_id, scorer_id, scorer_name, lock_expires_at
    into v_owner, v_scorer, v_name, v_exp from wl_matches where id = p_match;
  if v_owner is null then return query select false, 'Match not found'; return; end if;
  select role into v_role from wl_match_members
    where match_id = p_match and user_id = auth.uid();
  if auth.uid() <> v_owner and coalesce(v_role,'') <> 'scorer' then
    return query select false, coalesce(v_name,'Another scorer'); return;
  end if;
  if v_scorer is null or v_scorer = auth.uid() or v_exp < now() then
    update wl_matches set scorer_id = auth.uid(), scorer_name = p_name,
      lock_expires_at = now() + interval '45 seconds' where id = p_match;
    return query select true, p_name; return;
  end if;
  return query select false, coalesce(v_name,'Another scorer');
end $$;

create or replace function public.wl_release_scorer(p_match text)
returns void language sql security definer set search_path = public as $$
  update wl_matches set scorer_id = null, scorer_name = null, lock_expires_at = null
  where id = p_match and scorer_id = auth.uid();
$$;

-- Invite redemption: logged-in user joins match with the invite role.
create or replace function public.wl_redeem_invite(p_code text)
returns table (match_id text, role text) language plpgsql security definer
set search_path = public as $$
#variable_conflict use_column
declare v_match text; v_role text;
begin
  select i.match_id, i.role into v_match, v_role from wl_match_invites i
    where i.code = p_code and i.expires_at > now();
  if v_match is null then return; end if;
  insert into wl_match_members (match_id, user_id, role) values (v_match, auth.uid(), v_role)
    on conflict (match_id, user_id) do update set role = excluded.role;
  return query select v_match, v_role;
end $$;

-- Realtime for live score updates on public page.
do $$ begin
  alter publication supabase_realtime add table public.wl_matches;
exception when duplicate_object then null; end $$;

-- Wicketline tournament join codes (eFootball-style room code).
-- Run once in the SQL editor of the dedicated "wicketline" Supabase project.
-- Owner shares WL-XXXXXX; anyone with the code can view the tournament and
-- join as a guest player (name only, no account). Idempotent.

alter table public.wl_tournaments add column if not exists join_code text;
create unique index if not exists wl_tournaments_join_code_key
  on public.wl_tournaments (join_code) where join_code is not null;

-- Unambiguous alphabet: no 0/O, no 1/I.
create or replace function public.wl_gen_join_code()
returns text language plpgsql set search_path = public as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  body text; i int;
begin
  loop
    body := '';
    for i in 1..6 loop
      body := body || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    if not exists (select 1 from wl_tournaments where join_code = 'WL-' || body) then
      return 'WL-' || body;
    end if;
  end loop;
end $$;
revoke execute on function public.wl_gen_join_code() from public, anon, authenticated;

-- Backfill existing tournaments.
do $$ declare r record; begin
  for r in select id from public.wl_tournaments where join_code is null loop
    update public.wl_tournaments set join_code = public.wl_gen_join_code() where id = r.id;
  end loop;
end $$;

create table if not exists public.wl_tournament_members (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.wl_tournaments(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  display_name text not null,
  device_id text,
  role text not null default 'viewer' check (role in ('viewer','scorer')),
  created_at timestamptz default now()
);
create unique index if not exists wl_tournament_members_user_key
  on public.wl_tournament_members (tournament_id, user_id) where user_id is not null;
create unique index if not exists wl_tournament_members_device_key
  on public.wl_tournament_members (tournament_id, device_id) where device_id is not null;
alter table public.wl_tournament_members enable row level security;

create or replace function public.wl_is_tournament_owner(p_tournament text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from wl_tournaments t
    where t.id = p_tournament and t.owner_id = auth.uid());
$$;
create or replace function public.wl_is_tournament_member(p_tournament text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from wl_tournament_members tm
    where tm.tournament_id = p_tournament and tm.user_id = auth.uid());
$$;

-- Room members list is visible to everyone in the room (names only,
-- device_id hidden by column grants below). Joining happens only via RPC.
drop policy if exists wl_tournament_members_read on public.wl_tournament_members;
create policy wl_tournament_members_read on public.wl_tournament_members
  for select using (true);
drop policy if exists wl_tournament_members_owner_write on public.wl_tournament_members;
create policy wl_tournament_members_owner_write on public.wl_tournament_members
  for all using (public.wl_is_tournament_owner(tournament_id))
  with check (public.wl_is_tournament_owner(tournament_id));

-- Members may also read the tournament row.
drop policy if exists wl_tournaments_public_read on public.wl_tournaments;
create policy wl_tournaments_public_read on public.wl_tournaments for select
  using (is_public or auth.uid() = owner_id
         or public.wl_is_tournament_member(wl_tournaments.id));

-- Column privacy: join_code and device_id are never directly selectable.
-- Owner reads the code via wl_ensure_tournament_code(); code lookup and
-- joining go through the security-definer RPCs below.
revoke select on public.wl_tournaments from anon, authenticated;
grant select (id, owner_id, slug, is_public, state, updated_at)
  on public.wl_tournaments to anon, authenticated;
grant insert, update, delete on public.wl_tournaments to authenticated;
revoke select on public.wl_tournament_members from anon, authenticated;
grant select (id, tournament_id, user_id, display_name, role, created_at)
  on public.wl_tournament_members to anon, authenticated;
grant insert, update, delete on public.wl_tournament_members to authenticated;

-- Owner: get (or create) this tournament's join code.
create or replace function public.wl_ensure_tournament_code(p_tournament text)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if auth.uid() is null or not public.wl_is_tournament_owner(p_tournament) then
    raise exception 'Only the tournament owner can see the join code';
  end if;
  select join_code into v_code from wl_tournaments where id = p_tournament;
  if v_code is not null then return v_code; end if;
  loop
    begin
      update wl_tournaments set join_code = public.wl_gen_join_code()
        where id = p_tournament and join_code is null
        returning join_code into v_code;
      if v_code is not null then return v_code; end if;
      select join_code into v_code from wl_tournaments where id = p_tournament;
      return v_code;
    exception when unique_violation then null; -- retry with a fresh code
    end;
  end loop;
end $$;

-- Shared public payload: tournament + its teams + matches + room members.
create or replace function public.wl_tournament_payload(p_tournament text)
returns table (tournament_id text, tournament jsonb, teams jsonb, matches jsonb, members jsonb)
language sql security definer set search_path = public stable as $$
  select t.id, t.state,
    coalesce((select jsonb_agg(tm.state order by tm.state->>'name')
      from wl_teams tm
      where tm.owner_id = t.owner_id
        and tm.id in (select jsonb_array_elements_text(t.state->'teamIds'))), '[]'::jsonb),
    coalesce((select jsonb_agg(m.state->'match'
        order by m.state->'match'->>'date', m.state->'match'->>'name')
      from wl_matches m where m.tournament_id = t.id), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object(
        'display_name', mm.display_name, 'role', mm.role, 'created_at', mm.created_at)
        order by mm.created_at)
      from wl_tournament_members mm where mm.tournament_id = t.id), '[]'::jsonb)
  from wl_tournaments t where t.id = p_tournament;
$$;
revoke execute on function public.wl_tournament_payload(text) from public, anon, authenticated;

-- Normalize a typed code: "wl 7k4p9q" / "7K4P9Q" -> "WL-7K4P9Q" (or null).
create or replace function public.wl_normalize_join_code(p_code text)
returns text language sql immutable as $$
  select case
    when cleaned ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then 'WL-' || cleaned
    else null end
  from (select regexp_replace(
          case when length(raw) = 8 and raw like 'WL%' then substr(raw, 3) else raw end,
          '[^A-Z0-9]', '', 'g') as cleaned
        from (select regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g') as raw) s) n;
$$;

-- View by code, no login needed. Knowing the code is the permission.
create or replace function public.wl_find_tournament_by_code(p_code text)
returns table (tournament_id text, tournament jsonb, teams jsonb, matches jsonb, members jsonb)
language plpgsql security definer set search_path = public stable as $$
declare v_id text;
begin
  select id into v_id from wl_tournaments
    where join_code = public.wl_normalize_join_code(p_code);
  if v_id is null then return; end if;
  return query select * from public.wl_tournament_payload(v_id);
end $$;

-- View by id for logged-in members / public tournaments.
create or replace function public.wl_tournament_public(p_tournament text)
returns table (tournament_id text, tournament jsonb, teams jsonb, matches jsonb, members jsonb)
language plpgsql security definer set search_path = public stable as $$
begin
  if not exists (select 1 from wl_tournaments t where t.id = p_tournament
      and (t.is_public or t.owner_id = auth.uid()
           or public.wl_is_tournament_member(t.id))) then
    return;
  end if;
  return query select * from public.wl_tournament_payload(p_tournament);
end $$;

-- Join the room with code + name. NO account needed (guest player row with
-- device_id); logged-in users get user_id linked too. Owner joining own
-- room is a no-op returning role 'owner'.
create or replace function public.wl_join_tournament(p_code text, p_name text, p_device text)
returns table (tournament_id text, role text, display_name text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_id text; v_owner uuid; v_name text; v_existing uuid;
begin
  v_name := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if length(v_name) < 2 or length(v_name) > 40 then
    raise exception 'Enter your name (2-40 characters)';
  end if;
  if p_device is null or p_device !~ '^[A-Za-z0-9_-]{8,80}$' then
    raise exception 'Invalid device';
  end if;
  select id, owner_id into v_id, v_owner from wl_tournaments
    where join_code = public.wl_normalize_join_code(p_code);
  if v_id is null then
    raise exception 'No tournament found for this code. Check the code and try again.';
  end if;
  if auth.uid() is not null and auth.uid() = v_owner then
    return query select v_id, 'owner'::text, v_name; return;
  end if;
  select id into v_existing from wl_tournament_members
    where tournament_id = v_id
      and (device_id = p_device or (auth.uid() is not null and user_id = auth.uid()))
    limit 1;
  if v_existing is not null then
    update wl_tournament_members
      set display_name = v_name, device_id = p_device,
          user_id = coalesce(auth.uid(), user_id)
      where id = v_existing;
    return query select v_id,
      (select role from wl_tournament_members where id = v_existing), v_name;
    return;
  end if;
  if (select count(*) from wl_tournament_members where tournament_id = v_id) >= 500 then
    raise exception 'This tournament room is full';
  end if;
  if (select count(*) from wl_tournament_members
      where device_id = p_device and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many joins from this device. Try again later.';
  end if;
  insert into wl_tournament_members (tournament_id, user_id, display_name, device_id, role)
    values (v_id, auth.uid(), v_name, p_device, 'viewer');
  return query select v_id, 'viewer'::text, v_name;
end $$;

grant execute on function public.wl_ensure_tournament_code(text) to authenticated;
grant execute on function public.wl_find_tournament_by_code(text) to anon, authenticated;
grant execute on function public.wl_tournament_public(text) to anon, authenticated;
grant execute on function public.wl_join_tournament(text, text, text) to anon, authenticated;
