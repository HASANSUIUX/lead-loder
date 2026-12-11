-- Lead Loder — Supabase schema (Postgres)
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Free tier: 500 MB database, 1 GB storage, 50,000 MAU.
--
-- IMPORTANT — one shared login: the app is used by TWO people (the owner
-- and his brother). Both must sign in with the SAME email + password in
-- the app. Row-level security below gives each login its own data, so a
-- shared login is how the two of you see the same projects.
-- Do NOT create a second login in the app, or you will see an empty app.
--
-- Also: in Supabase Dashboard -> Authentication -> Providers -> Email,
-- turn OFF "Confirm email" (the free plan's built-in email only delivers
-- to team members). With confirmation off, sign-up works immediately.

-- --------------------------------------------------------------------------
-- Tables
-- --------------------------------------------------------------------------
create table if not exists public.ai_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  service text not null,
  name text not null,
  note text not null default '',
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  title text not null,
  description text not null default '',
  style text not null default '',
  aspect_ratio text not null default '2.39:1',
  language text not null default 'English',
  next_serial int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scenes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  number int not null,
  title text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.shots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  scene_id uuid references public.scenes (id) on delete cascade,
  serial text not null,
  title text not null default 'Untitled shot',
  duration_sec numeric not null default 5,
  camera text not null default '',
  action text not null default '',
  dialogue text not null default '',
  status text not null default 'todo',
  main_prompt text not null default '',
  correction_prompt text not null default '',
  keyframes jsonb not null default '[{"note":"","image_url":""},{"note":"","image_url":""},{"note":"","image_url":""},{"note":"","image_url":""}]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null,
  kind text not null default 'character',
  lock_text text not null default '',
  reference_url text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid references public.projects (id) on delete set null,
  event text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- Row-level security: every row belongs to exactly one login.
-- --------------------------------------------------------------------------
alter table public.ai_accounts enable row level security;
alter table public.projects enable row level security;
alter table public.scenes enable row level security;
alter table public.shots enable row level security;
alter table public.characters enable row level security;
alter table public.history enable row level security;

-- One policy set per table: owner-only for all operations.
create policy "owner all" on public.ai_accounts
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner all" on public.projects
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner all" on public.scenes
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner all" on public.shots
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner all" on public.characters
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner all" on public.history
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Keep updated_at fresh.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();
drop trigger if exists shots_touch on public.shots;
create trigger shots_touch before update on public.shots
  for each row execute function public.touch_updated_at();
