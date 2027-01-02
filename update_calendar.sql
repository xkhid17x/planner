-- Run once in Supabase > SQL Editor (safe to run again).
-- Stores imported Google Calendar (.ics) events (one row per occurrence).

create table if not exists public.calendar_events(
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text not null default 'google-ics',
  uid text not null,
  occurrence_key text not null,
  title text not null default '(No title)',
  description text,
  location text,
  start_at timestamptz,
  end_at timestamptz,
  start_date date,
  end_date date,
  all_day boolean not null default false,
  imported_at timestamptz not null default now()
);
alter table public.calendar_events enable row level security;
drop policy if exists own on public.calendar_events;
create policy own on public.calendar_events for all using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select, insert, update, delete on public.calendar_events to authenticated, service_role;
create unique index if not exists calendar_events_user_occurrence_uidx on public.calendar_events(user_id, occurrence_key);
create index if not exists calendar_events_user_start_idx on public.calendar_events(user_id, start_date, start_at);
