-- Run this once in your Supabase Dashboard -> SQL Editor
-- Creates the owner-scoped briefs table and Row Level Security policies.

create table if not exists public.briefs (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  request_text text not null check (char_length(request_text) between 1 and 12000),
  initial_readiness_score integer not null check (initial_readiness_score between 0 and 100),
  readiness_score integer not null check (readiness_score between 0 and 100),
  has_edits boolean not null default false,
  points jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  brief jsonb,
  trust jsonb,
  portal_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists briefs_owner_updated_idx
  on public.briefs (owner_id, updated_at desc);

create or replace function public.set_briefs_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_briefs_updated_at on public.briefs;
create trigger trg_briefs_updated_at
  before update on public.briefs
  for each row
  execute function public.set_briefs_updated_at();

alter table public.briefs enable row level security;

drop policy if exists "Users can view own briefs" on public.briefs;
create policy "Users can view own briefs"
  on public.briefs
  for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Users can create own briefs" on public.briefs;
create policy "Users can create own briefs"
  on public.briefs
  for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "Users can update own briefs" on public.briefs;
create policy "Users can update own briefs"
  on public.briefs
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Users can delete own briefs" on public.briefs;
create policy "Users can delete own briefs"
  on public.briefs
  for delete
  to authenticated
  using (auth.uid() = owner_id);
