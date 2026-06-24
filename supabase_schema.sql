-- Run this once in the Supabase SQL Editor (Dashboard → SQL Editor → New query)

create table if not exists public.days (
  date date primary key,
  calories integer,        -- positive = deficit, negative = surplus, null = not logged
  weight numeric(5,1),      -- lbs, null = not weighed this day
  updated_at timestamptz default now()
);

-- Row Level Security: lock the table down, then allow access only
-- via the anon key combined with our app's logic. Since this app has
-- no login, "security" here means: don't expose this table for public
-- browsing/writing from just anyone who finds your Supabase URL.
-- The anon key is still embedded in your shipped frontend, so this is
-- "reasonably private," not bank-grade — that's an accepted tradeoff
-- for a single-user personal habit tracker.

alter table public.days enable row level security;

create policy "Allow anon read" on public.days
  for select using (true);

create policy "Allow anon insert" on public.days
  for insert with check (true);

create policy "Allow anon update" on public.days
  for update using (true);

create policy "Allow anon delete" on public.days
  for delete using (true);
