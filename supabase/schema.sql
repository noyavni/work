-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  trade text,
  phone text,
  slug text unique not null,
  hours jsonb not null default '{"0":[8,18],"1":[8,18],"2":[8,18],"3":[8,18],"4":[8,18],"5":[8,13],"6":null}',
  created_at timestamptz default now()
);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references profiles on delete cascade,
  day date not null,
  start numeric not null,
  duration numeric not null default 1,
  kind text not null check (kind in ('job','block','request')),
  status text not null check (status in ('pending','approved','declined')),
  title text, client_name text, phone text, address text, note text,
  created_at timestamptz default now()
);
create index if not exists jobs_owner_day on jobs (owner, day);

-- Each professional sees and changes only their own rows.
alter table profiles enable row level security;
alter table jobs enable row level security;
drop policy if exists own_profile on profiles;
create policy own_profile on profiles for all using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists own_jobs on jobs;
create policy own_jobs on jobs for all using (owner = auth.uid()) with check (owner = auth.uid());

-- Live updates for the owner's calendar.
alter publication supabase_realtime add table jobs;

-- Public booking page: three functions that clients may call without logging in.
-- They expose only the name, working hours and taken times, never other clients' details.
create or replace function public_profile(p_slug text)
returns table (name text, trade text, hours jsonb)
language sql security definer set search_path = public stable as $$
  select name, trade, hours from profiles where slug = p_slug
$$;

create or replace function public_busy(p_slug text, p_from date, p_to date)
returns table (day date, start numeric, duration numeric)
language sql security definer set search_path = public stable as $$
  select j.day, j.start, j.duration from jobs j join profiles p on p.id = j.owner
  where p.slug = p_slug and j.status <> 'declined' and j.day between p_from and p_to
$$;

create or replace function book_request(p_slug text, p_day date, p_start numeric, p_name text, p_phone text, p_address text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_id uuid;
begin
  select id into v_owner from profiles where slug = p_slug;
  if v_owner is null then raise exception 'not found'; end if;
  if p_day < current_date or p_day > current_date + 31 then raise exception 'out of range'; end if;
  if length(coalesce(p_name,'')) = 0 or length(regexp_replace(coalesce(p_phone,''), '\D', '', 'g')) < 9 then raise exception 'missing details'; end if;
  -- lock the owner's row so two clients can't grab the same hour at once
  perform 1 from profiles where id = v_owner for update;
  if exists (select 1 from jobs where owner = v_owner and day = p_day and status <> 'declined'
             and p_start < start + duration and start < p_start + 1) then
    raise exception 'taken';
  end if;
  insert into jobs (owner, day, start, duration, kind, status, client_name, phone, address, note)
  values (v_owner, p_day, p_start, 1, 'request', 'pending', left(p_name,80), left(p_phone,20), left(p_address,160), left(p_note,500))
  returning id into v_id;
  return v_id;
end $$;

grant execute on function public_profile(text), public_busy(text, date, date),
  book_request(text, date, numeric, text, text, text, text) to anon, authenticated;
