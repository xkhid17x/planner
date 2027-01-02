create table tasks(id bigint generated always as identity primary key,
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 day int not null check(day between 0 and 6), title text not null check(length(title) between 1 and 120),
 remind_at time, once_week date, done_week date, last_sent date, note text, due date, done_note text,
 priority text not null default 'medium' check(priority in ('urgent','high','medium','low')));
create table reflections(user_id uuid not null default auth.uid() references auth.users on delete cascade,
 day date, well text, improve text, actions text, notes text, primary key(user_id,day));
create table subs(endpoint text primary key,
 user_id uuid not null default auth.uid() references auth.users on delete cascade, sub jsonb not null);
alter table tasks enable row level security;
alter table reflections enable row level security;
alter table subs enable row level security;
create policy own on tasks for all using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own on reflections for all using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own on subs for all using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select, insert, update, delete on tasks, reflections, subs to authenticated, service_role;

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
create policy own on public.goals for all using(user_id=auth.uid()) with check(user_id=auth.uid());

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
create policy own on public.calendar_events for all using(user_id=auth.uid()) with check(user_id=auth.uid());
create unique index if not exists calendar_events_user_occurrence_uidx on public.calendar_events(user_id, occurrence_key);
create index if not exists calendar_events_user_start_idx on public.calendar_events(user_id, start_date, start_at);
create index if not exists goals_user_year_quarter_idx on public.goals(user_id, year, quarter);

grant select, insert, update, delete on public.goals, public.calendar_events to authenticated, service_role;
