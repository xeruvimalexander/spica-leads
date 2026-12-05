-- Заявки «Спица»: таблицы, права и RLS.
-- Вставка заявок — только серверным секретным ключом (service_role, обходит RLS).
-- Чтение и смена статуса — только пользователи из public.admins.

create type public.lead_status as enum ('new', 'in_progress', 'closed');

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  comment text not null check (char_length(comment) between 3 and 1000),
  status public.lead_status not null default 'new',
  ip_hash text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$')
);

create index leads_created_at_idx on public.leads (created_at desc);
create index leads_status_created_at_idx on public.leads (status, created_at desc);
create index leads_phone_created_at_idx on public.leads (phone, created_at desc);
create index leads_ip_hash_created_at_idx on public.leads (ip_hash, created_at desc);

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.leads enable row level security;
alter table public.admins enable row level security;

-- Снимаем права, которые Supabase по умолчанию выдаёт anon/authenticated.
revoke all on table public.leads from public, anon, authenticated;
revoke all on table public.admins from public, anon, authenticated;

-- Авторизованным — только чтение и изменение одной колонки status (дальше режет RLS).
grant select on table public.leads to authenticated;
grant update (status) on table public.leads to authenticated;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create policy "admins read leads" on public.leads
  for select to authenticated
  using ((select public.is_admin()));

create policy "admins update lead status" on public.leads
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Новые объекты в public больше не получают права для anon/authenticated автоматически.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
