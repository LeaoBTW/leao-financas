-- =====================================================================
-- Espaço usado pelos comprovantes, somado no servidor
-- =====================================================================
-- O Início e os Ajustes só precisam do total e da quantidade; antes o app baixava
-- a lista inteira de comprovantes para somar no celular.

create or replace function public.uso_comprovantes()
returns table (bytes bigint, quantidade bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(c.tamanho), 0)::bigint, count(*)::bigint
  from public.comprovantes c
  where c.user_id = (select auth.uid());
$$;

revoke execute on function public.uso_comprovantes() from public, anon;
grant execute on function public.uso_comprovantes() to authenticated;
