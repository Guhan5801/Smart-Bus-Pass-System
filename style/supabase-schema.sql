-- Run this in Supabase SQL Editor
-- 1) Auth is managed by Supabase Auth (email/password)
-- 2) This script creates profile/app/pass/notification tables and storage policies

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  mobile text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, mobile)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1), 'User'),
    new.email,
    new.raw_user_meta_data ->> 'mobile'
  )
  on conflict (id) do update
    set name = excluded.name,
        email = excluded.email,
        mobile = excluded.mobile,
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

insert into public.profiles (id, name, email, mobile)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1), 'User') as name,
  u.email,
  u.raw_user_meta_data ->> 'mobile' as mobile
from auth.users u
on conflict (id) do update
  set name = excluded.name,
      email = excluded.email,
      mobile = excluded.mobile,
      updated_at = now();

create table if not exists public.applications (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text not null,
  name text not null,
  mobile text,
  dob date,
  gender text,
  address text,
  pass_type text,
  from_route text,
  to_route text,
  validity integer,
  validity_text text,
  status text not null default 'pending',
  applied_date date not null default current_date,
  updated_date date not null default current_date,
  amount integer not null default 0,
  payment_status text not null default 'paid',
  payment_method text,
  documents jsonb,
  pass_number text,
  created_at timestamptz not null default now()
);

create index if not exists idx_applications_user_id on public.applications(user_id);
create index if not exists idx_applications_mobile on public.applications(mobile);

create table if not exists public.passes (
  pass_number text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text not null,
  name text not null,
  pass_type text,
  route text,
  issue_date date,
  expiry_date date,
  status text,
  qr_code text,
  application_id text references public.applications(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_passes_user_id on public.passes(user_id);

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  message text not null,
  read boolean not null default false,
  timestamp timestamptz not null default now()
);

create index if not exists idx_notifications_user_id on public.notifications(user_id);

alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.passes enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_upsert_own" on public.profiles;
drop policy if exists "applications_select_own" on public.applications;
drop policy if exists "applications_write_own" on public.applications;
drop policy if exists "passes_select_own" on public.passes;
drop policy if exists "passes_write_own" on public.passes;
drop policy if exists "notifications_select_own" on public.notifications;
drop policy if exists "notifications_write_own" on public.notifications;
drop policy if exists "documents_select_public" on storage.objects;
drop policy if exists "documents_insert_own" on storage.objects;
drop policy if exists "documents_update_own" on storage.objects;
drop policy if exists "documents_delete_own" on storage.objects;

create policy "profiles_select_own" on public.profiles
for select using (auth.uid() = id);

create policy "profiles_upsert_own" on public.profiles
for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "applications_select_own" on public.applications
for select using (auth.uid() = user_id);

create policy "applications_write_own" on public.applications
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "passes_select_own" on public.passes
for select using (auth.uid() = user_id);

create policy "passes_write_own" on public.passes
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "notifications_select_own" on public.notifications
for select using (auth.uid() = user_id);

create policy "notifications_write_own" on public.notifications
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('documents', 'documents', true)
on conflict (id) do nothing;

create policy "documents_select_public" on storage.objects
for select using (bucket_id = 'documents');

create policy "documents_insert_own" on storage.objects
for insert with check (
  bucket_id = 'documents' and auth.uid()::text = split_part(name, '/', 1)
);

create policy "documents_update_own" on storage.objects
for update using (
  bucket_id = 'documents' and auth.uid()::text = split_part(name, '/', 1)
);

create policy "documents_delete_own" on storage.objects
for delete using (
  bucket_id = 'documents' and auth.uid()::text = split_part(name, '/', 1)
);
