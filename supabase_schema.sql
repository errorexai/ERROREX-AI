-- Run once in your Supabase SQL Editor to connect & back up the complete ERROREX AI website
-- (Accounts, User Profiles, Chat Threads, History, Favorites, Saved Drafts, Settings & Cloud Backups).

create table if not exists public.errorex_accounts (
  id text primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.errorex_accounts
  add column if not exists name text,
  add column if not exists email text,
  add column if not exists password_hash text,
  add column if not exists created_at timestamptz not null default now();

create table if not exists public.errorex_profiles (
  user_id text primary key references public.errorex_accounts(id) on delete cascade,
  name text not null,
  email text not null,
  appearance text not null default 'dark',
  shine_color text not null default 'royal-gold',
  default_language text not null default 'English',
  updated_at timestamptz not null default now()
);

alter table public.errorex_profiles
  add column if not exists user_id text,
  add column if not exists name text,
  add column if not exists email text,
  add column if not exists appearance text not null default 'dark',
  add column if not exists shine_color text not null default 'royal-gold',
  add column if not exists default_language text not null default 'English',
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.errorex_workspaces (
  user_id text primary key references public.errorex_accounts(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  threads jsonb not null default '[]'::jsonb,
  active_thread_id text,
  history jsonb not null default '[]'::jsonb,
  favorites jsonb not null default '[]'::jsonb,
  drafts jsonb not null default '[]'::jsonb,
  notifications jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.errorex_workspaces
  add column if not exists settings jsonb not null default '{}'::jsonb,
  add column if not exists threads jsonb not null default '[]'::jsonb,
  add column if not exists active_thread_id text,
  add column if not exists history jsonb not null default '[]'::jsonb,
  add column if not exists favorites jsonb not null default '[]'::jsonb,
  add column if not exists drafts jsonb not null default '[]'::jsonb,
  add column if not exists notifications jsonb not null default '[]'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.errorex_backups (
  id text primary key,
  user_id text not null references public.errorex_accounts(id) on delete cascade,
  label text not null,
  payload jsonb not null,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.errorex_backups
  add column if not exists user_id text,
  add column if not exists label text,
  add column if not exists payload jsonb,
  add column if not exists summary jsonb not null default '{}'::jsonb,
  add column if not exists created_at timestamptz not null default now();

create index if not exists idx_errorex_backups_user_created
  on public.errorex_backups (user_id, created_at desc);

alter table public.errorex_accounts enable row level security;
alter table public.errorex_profiles enable row level security;
alter table public.errorex_workspaces enable row level security;
alter table public.errorex_backups enable row level security;

notify pgrst, 'reload schema';
