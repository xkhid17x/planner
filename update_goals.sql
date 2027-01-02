-- Run once in Supabase > SQL Editor (safe to run again).
-- Adds yearly goals (one row per goal).

create table if not exists public.goals(
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check(length(title) between 1 and 160),
  notes text,
  start_date date not null default current_date,
  quarter int not null check(quarter between 1 and 4),
  year int not null,
  done boolean not null default false,
  done_at date,
  created_at timestamptz not null default now()
);
alter table public.goals enable row level security;
drop policy if exists own on public.goals;
create policy own on public.goals for all using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select, insert, update, delete on public.goals to authenticated, service_role;
create index if not exists goals_user_year_quarter_idx on public.goals(user_id, year, quarter);
