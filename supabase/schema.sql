-- PlateRoster — Supabase Postgres Schema
-- Run this once in your Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.plateroster_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security so every user can only access their own data
alter table public.plateroster_states enable row level security;

drop policy if exists "Users can read own PlateRoster state" on public.plateroster_states;
create policy "Users can read own PlateRoster state"
  on public.plateroster_states
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own PlateRoster state" on public.plateroster_states;
create policy "Users can insert own PlateRoster state"
  on public.plateroster_states
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own PlateRoster state" on public.plateroster_states;
create policy "Users can update own PlateRoster state"
  on public.plateroster_states
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own PlateRoster state" on public.plateroster_states;
create policy "Users can delete own PlateRoster state"
  on public.plateroster_states
  for delete
  using (auth.uid() = user_id);
