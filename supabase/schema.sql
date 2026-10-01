-- AuraFit cloud sync schema.
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
--
-- Design: each table is a thin wrapper (id, user_id, a couple of indexed
-- columns, updated_at) around a `data jsonb` column holding the same shape
-- the app already keeps locally (Profile / DailyLog / WorkoutLog / ...).
-- That keeps local <-> remote mapping nearly 1:1, which matters a lot for a
-- first sync implementation — less surface for subtle field-mapping bugs.

-- ───────────────────────── profiles (one row per user) ─────────────────────────
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ───────────────────────── daily_logs (one row per user per date) ──────────────
create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);
create index if not exists daily_logs_user_date_idx on public.daily_logs (user_id, date);

-- ───────────────────────── workout_logs ─────────────────────────────────────────
create table if not exists public.workout_logs (
  id text primary key, -- reuses the app's own local id (e.g. "seed_workout_2026-01-01")
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists workout_logs_user_date_idx on public.workout_logs (user_id, date);

-- ───────────────────────── frequent_foods ────────────────────────────────────────
create table if not exists public.frequent_foods (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists frequent_foods_user_idx on public.frequent_foods (user_id);

-- ───────────────────────── epoch_snapshots ───────────────────────────────────────
create table if not exists public.epoch_snapshots (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  start_date date not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists epoch_snapshots_user_idx on public.epoch_snapshots (user_id);

-- ───────────────────────── insights ──────────────────────────────────────────────
create table if not exists public.insights (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists insights_user_idx on public.insights (user_id);

-- ───────────────────────── Row Level Security ────────────────────────────────────
-- Every table: a signed-in user can only ever see/touch their own rows.
alter table public.profiles enable row level security;
alter table public.daily_logs enable row level security;
alter table public.workout_logs enable row level security;
alter table public.frequent_foods enable row level security;
alter table public.epoch_snapshots enable row level security;
alter table public.insights enable row level security;

do $$
declare
  t text;
begin
  for t in select unnest(array['profiles', 'daily_logs', 'workout_logs', 'frequent_foods', 'epoch_snapshots', 'insights'])
  loop
    execute format('drop policy if exists "own rows only" on public.%I', t);
    execute format(
      'create policy "own rows only" on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t
    );
  end loop;
end $$;
