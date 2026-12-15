-- Применяется ПОСЛЕ деплоя кода ДЗ №2: старая колонка status больше не используется (её заменил stage).
drop index if exists public.leads_status_created_at_idx;
drop policy if exists "admins update lead status" on public.leads;
alter table public.leads drop column if exists status;
drop type if exists public.lead_status;

create policy "admins update lead stage and notes" on public.leads
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
