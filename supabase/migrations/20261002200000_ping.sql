-- =====================================================================
-- "Cutucão" para o projeto grátis não hibernar
-- =====================================================================
-- O plano grátis pausa o projeto depois de 7 dias sem uso. Se o app ficar 3 dias sem
-- falar com o servidor, ele chama esta função em segundo plano: uma consulta mínima,
-- que não lê nenhuma tabela e não devolve nenhum dado.

create or replace function public.ping()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select now() $$;

revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
