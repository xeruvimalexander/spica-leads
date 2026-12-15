-- ДЗ №2: воронка CRM, история этапов, источники, визитки, генерации картинок.
-- Права: authenticated режет is_admin() в RLS; anon — ничего; сервер ходит секретным ключом (service_role).

create type public.lead_stage as enum ('new', 'contacted', 'diagnosis', 'in_repair', 'paid', 'rejected');
create type public.lead_source as enum ('site', 'manual', 'card', 'telegram');

alter table public.leads
  add column stage public.lead_stage not null default 'new',
  add column source public.lead_source not null default 'site',
  add column notes text not null default '' check (char_length(notes) <= 5000),
  add column company text check (company is null or char_length(company) <= 200),
  add column email text check (email is null or (char_length(email) <= 200 and email ~ '^[^@\s<>"'']+@[^@\s<>"'']+\.[^@\s<>"'']+$')),
  add column position text check (position is null or char_length(position) <= 200),
  add column telegram_user_id bigint check (telegram_user_id is null or telegram_user_id > 0),
  add column card_path text check (card_path is null or card_path ~ '^cards/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$');

-- Перенос старого статуса в этап (колонка status удаляется отдельной миграцией 0003 после деплоя кода).
update public.leads set stage = case status
  when 'new' then 'new'::public.lead_stage
  when 'in_progress' then 'in_repair'::public.lead_stage
  when 'closed' then 'paid'::public.lead_stage
end;

-- У ручных клиентов и визиток комментария может не быть; форма сайта по-прежнему требует 3+ символа (zod).
alter table public.leads drop constraint leads_comment_check;
alter table public.leads alter column comment set default '';
alter table public.leads add constraint leads_comment_check check (char_length(comment) <= 1000);

create index leads_stage_created_at_idx on public.leads (stage, created_at desc);
create index leads_tg_created_at_idx on public.leads (telegram_user_id, created_at desc) where telegram_user_id is not null;

-- ---------- История этапов (пишет только триггер)
create table public.lead_stage_history (
  id bigint generated always as identity primary key,
  lead_id uuid not null references public.leads (id) on delete cascade,
  from_stage public.lead_stage,
  to_stage public.lead_stage not null,
  changed_at timestamptz not null default now()
);
create index lead_stage_history_lead_idx on public.lead_stage_history (lead_id, changed_at);

create function public.log_lead_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_stage_history (lead_id, from_stage, to_stage) values (new.id, null, new.stage);
  elsif old.stage is distinct from new.stage then
    insert into public.lead_stage_history (lead_id, from_stage, to_stage) values (new.id, old.stage, new.stage);
  end if;
  return new;
end;
$$;
revoke execute on function public.log_lead_stage() from public, anon, authenticated;

create trigger leads_stage_history_ins after insert on public.leads
  for each row execute function public.log_lead_stage();
create trigger leads_stage_history_upd after update of stage on public.leads
  for each row execute function public.log_lead_stage();

-- Стартовая запись для уже существующих заявок.
insert into public.lead_stage_history (lead_id, from_stage, to_stage, changed_at)
  select id, null, stage, created_at from public.leads;

-- ---------- Генерации (покраска велосипеда)
create table public.generations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  telegram_user_id bigint not null check (telegram_user_id > 0),
  color text not null check (color in ('red', 'blue', 'green', 'yellow', 'orange', 'black', 'white', 'purple')),
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  source_path text check (source_path is null or source_path ~ '^[0-9a-f-]{36}/source\.(jpg|png|webp)$'),
  result_path text check (result_path is null or result_path ~ '^[0-9a-f-]{36}/result\.(jpg|png)$')
);
create index generations_tg_created_idx on public.generations (telegram_user_id, created_at desc);
create index generations_created_idx on public.generations (created_at desc);

-- ---------- Права
alter table public.lead_stage_history enable row level security;
alter table public.generations enable row level security;
revoke all on table public.lead_stage_history from public, anon, authenticated;
revoke all on table public.generations from public, anon, authenticated;

grant insert (name, phone, comment, source, company, email, position, notes, card_path) on table public.leads to authenticated;
grant update (stage, notes) on table public.leads to authenticated;
grant select on table public.lead_stage_history to authenticated;
grant select on table public.generations to authenticated;

-- Серверу (секретный ключ) — явно, не полагаясь на настройки по умолчанию.
grant select, insert, update, delete on table public.leads to service_role;
grant select, insert on table public.lead_stage_history to service_role;
grant select, insert, update, delete on table public.generations to service_role;

create policy "admins insert manual or card leads" on public.leads
  for insert to authenticated
  with check ((select public.is_admin()) and source in ('manual', 'card') and telegram_user_id is null);

create policy "admins read stage history" on public.lead_stage_history
  for select to authenticated
  using ((select public.is_admin()));

create policy "admins read generations" on public.generations
  for select to authenticated
  using ((select public.is_admin()));

-- ---------- Атомарные лимиты (только сервер)
-- Резерв генерации: блокировка → счёт за сутки по Кишинёву (неудачные тоже считаются) → строка pending.
create function public.reserve_generation(p_tg bigint, p_color text, p_user_limit int, p_global_limit int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'Europe/Chisinau') at time zone 'Europe/Chisinau';
  mine int;
  total int;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('spica.generations'));
  select count(*) into total from public.generations g where g.created_at >= day_start;
  select count(*) into mine from public.generations g where g.created_at >= day_start and g.telegram_user_id = p_tg;
  if mine >= p_user_limit then
    return jsonb_build_object('ok', false, 'reason', 'user_limit', 'used', mine);
  end if;
  if total >= p_global_limit then
    return jsonb_build_object('ok', false, 'reason', 'global_limit', 'used', mine);
  end if;
  insert into public.generations (telegram_user_id, color) values (p_tg, p_color) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'used', mine + 1);
end;
$$;

-- Заявка из Mini App: блокировка → не больше p_limit за 10 минут на пользователя Telegram → вставка.
create function public.insert_tg_lead(p_tg bigint, p_name text, p_phone text, p_comment text, p_limit int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent int;
  row_id uuid;
  row_created timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('spica.tg_lead'), (p_tg % 2147483647)::int);
  select count(*) into recent from public.leads l
    where l.telegram_user_id = p_tg and l.created_at > now() - interval '10 minutes';
  if recent >= p_limit then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.leads (name, phone, comment, source, telegram_user_id)
    values (p_name, p_phone, p_comment, 'telegram', p_tg)
    returning id, created_at into row_id, row_created;
  return jsonb_build_object('ok', true, 'id', row_id, 'created_at', row_created);
end;
$$;

revoke execute on function public.reserve_generation(bigint, text, int, int) from public, anon, authenticated;
revoke execute on function public.insert_tg_lead(bigint, text, text, text, int) from public, anon, authenticated;
grant execute on function public.reserve_generation(bigint, text, int, int) to service_role;
grant execute on function public.insert_tg_lead(bigint, text, text, text, int) to service_role;

-- ---------- Storage: приватные бакеты, без политик для anon/authenticated (доступ только сервером + подписанные ссылки)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cards', 'cards', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('generations', 'generations', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
