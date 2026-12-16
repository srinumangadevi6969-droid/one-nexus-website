-- ONE NEXUS client requests. Run once in Supabase → SQL Editor → New query → Run.

create table if not exists public.requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  form_type     text not null check (form_type in ('Brochure','Menu')),
  status        text not null default 'Open' check (status in ('Open','Closed')),
  business_name text not null,
  contact_name  text not null,
  phone         text not null,
  email         text not null,
  answers       jsonb not null default '{}'::jsonb,
  closed_at     timestamptz
);
create index if not exists requests_created_idx on public.requests (created_at desc);

-- Row Level Security: the public can do nothing directly.
-- New rows come only through /api/request (server, service-role key).
-- Only the admin email can read and change status.
alter table public.requests enable row level security;

drop policy if exists "admin can read" on public.requests;
create policy "admin can read" on public.requests
  for select to authenticated
  using ((auth.jwt() ->> 'email') = 'onenexus789@gmail.com');

drop policy if exists "admin can update" on public.requests;
create policy "admin can update" on public.requests
  for update to authenticated
  using ((auth.jwt() ->> 'email') = 'onenexus789@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'onenexus789@gmail.com');

-- admin may only change status / closed_at, not client answers
revoke update on public.requests from authenticated;
grant update (status, closed_at) on public.requests to authenticated;
grant select on public.requests to authenticated;
-- server (/api/request) writes with the service-role key: newer Supabase projects need this granted explicitly
grant select, insert on public.requests to service_role;

-- ───────────── Day 11: contact-form leads ─────────────
create table if not exists public.leads (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status     text not null default 'Open' check (status in ('Open','Closed')),
  name       text not null,
  email      text not null,
  phone      text not null default '',
  business   text not null default '',
  message    text not null,
  closed_at  timestamptz
);
create index if not exists leads_created_idx on public.leads (created_at desc);

-- same rules as requests: inserts only via /api/lead, only the admin can read / change status
alter table public.leads enable row level security;

drop policy if exists "admin can read" on public.leads;
create policy "admin can read" on public.leads
  for select to authenticated
  using ((auth.jwt() ->> 'email') = 'onenexus789@gmail.com');

drop policy if exists "admin can update" on public.leads;
create policy "admin can update" on public.leads
  for update to authenticated
  using ((auth.jwt() ->> 'email') = 'onenexus789@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'onenexus789@gmail.com');

revoke update on public.leads from authenticated;
grant update (status, closed_at) on public.leads to authenticated;
grant select on public.leads to authenticated;
grant select, insert on public.leads to service_role;
