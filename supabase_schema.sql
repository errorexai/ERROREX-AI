-- Run once in your Supabase SQL Editor to persist ERROREX AI accounts across deployments.
create table if not exists public.errorex_accounts (
  id text primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.errorex_accounts enable row level security;
