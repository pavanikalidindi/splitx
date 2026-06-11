-- Drop existing tables if they exist to allow clean re-initialization
drop table if exists public.settlements cascade;
drop table if exists public.expense_splits cascade;
drop table if exists public.expenses cascade;
drop table if exists public.group_members cascade;
drop table if exists public.groups cascade;
drop table if exists public.users cascade;

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Create users table (extends auth.users)
create table public.users (
  id uuid references auth.users on delete cascade primary key,
  display_name text not null,
  username text unique not null,
  email text unique not null,
  splitx_id text unique not null,
  avatar_url text,
  created_at timestamptz default timezone('utc'::text, now()) not null,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

-- Function to generate a random SplitX ID (format: SPX-483729)
create or replace function public.generate_user_code() 
returns text as $$
declare
  chars text := '0123456789';
  result text;
  already_exists boolean;
begin
  loop
    result := 'SPX-';
    for i in 1..6 loop
      result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
    end loop;
    select exists(select 1 from public.users where splitx_id = result) into already_exists;
    exit when not already_exists;
  end loop;
  return result;
end;
$$ language plpgsql security definer;

-- Trigger to automatically create a profile for new auth.users
create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_username text;
  v_display_name text;
begin
  v_username := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1));
  -- Avoid collisions
  if exists (select 1 from public.users where username = v_username) then
    v_username := v_username || floor(random() * 10000)::text;
  end if;
  
  v_display_name := coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));

  insert into public.users (id, display_name, username, email, splitx_id, avatar_url)
  values (
    new.id,
    v_display_name,
    v_username,
    new.email,
    public.generate_user_code(),
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$ language plpgsql security definer;

-- Drop trigger if it exists and recreate
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Create groups table
create table public.groups (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  description text,
  avatar_url text,
  invite_code text unique not null default substring(md5(random()::text) from 1 for 12),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz default timezone('utc'::text, now()) not null,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

-- Create group members table
create table public.group_members (
  group_id uuid references public.groups(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  joined_at timestamptz default timezone('utc'::text, now()) not null,
  primary key (group_id, user_id)
);

-- Create expenses table
create table public.expenses (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  title text not null,
  amount numeric(12, 2) not null check (amount > 0),
  notes text,
  paid_by uuid references public.users(id) on delete cascade not null,
  split_type text not null check (split_type in ('equal', 'percentage', 'exact')),
  expense_date timestamptz default timezone('utc'::text, now()) not null,
  receipt_url text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz default timezone('utc'::text, now()) not null,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

-- Create expense splits table
create table public.expense_splits (
  id uuid default gen_random_uuid() primary key,
  expense_id uuid references public.expenses(id) on delete cascade not null,
  user_id uuid references public.users(id) on delete cascade not null,
  share_amount numeric(12, 2) not null check (share_amount >= 0),
  share_percentage numeric(5, 2) check (share_percentage >= 0 and share_percentage <= 100),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  unique (expense_id, user_id)
);

-- Create settlements table
create table public.settlements (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  payer_id uuid references public.users(id) on delete cascade not null,
  payee_id uuid references public.users(id) on delete cascade not null,
  amount numeric(12, 2) not null check (amount > 0),
  notes text,
  settled_at timestamptz default timezone('utc'::text, now()) not null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz default timezone('utc'::text, now()) not null
);
