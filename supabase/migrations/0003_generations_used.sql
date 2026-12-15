-- Сколько покрасок пользователь Telegram уже потратил сегодня (по Кишинёву) — для счётчика в Mini App.
create function public.generations_used_today(p_tg bigint)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.generations g
  where g.telegram_user_id = p_tg
    and g.created_at >= date_trunc('day', now() at time zone 'Europe/Chisinau') at time zone 'Europe/Chisinau';
$$;
revoke execute on function public.generations_used_today(bigint) from public, anon, authenticated;
grant execute on function public.generations_used_today(bigint) to service_role;
