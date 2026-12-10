-- Classificar gastos (pedido do dono, 09/10): compra parcelada conta pelo dia em que foi feita
-- (o dia que o banco informa; senão o da 1ª parcela; senão a data da parcela menos os meses
-- das parcelas anteriores), e não pelo dia da parcela. A fila é ordenada por esse dia, e a
-- parcela que representa a compra é a de menor número.

create or replace function public.gastos_para_classificar(p_user uuid)
returns table (id text, chave text, data timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with base as (
    select t.*
      from public.transactions t
      join public.accounts a on a.id = t.account_id
     where t.user_id = p_user
       and a.duplicada_de is null and not a.oculta
       and t.sentido = 'saida'
       and coalesce(t.status, '') <> 'PENDING'
       and t.data <= now() + interval '1 day'
       and coalesce(t.natureza, 'saida') not in ('pagamento_fatura', 'total_fatura', 'ajuste', 'estorno')
       and not coalesce(t.movimento_interno_manual, t.movimento_interno, false)
       and not public.categoria_julgada(t)
  ),
  -- Parcelas de todas as compras (para saber se outra parcela da mesma compra já foi julgada).
  julgadas as (
    select public.chave_compra(t) as chave, t.valor
      from public.transactions t
     where t.user_id = p_user and t.total_parcelas >= 2 and t.sentido = 'saida'
       and public.categoria_julgada(t)
  ),
  pendentes as (
    select b.id, public.chave_compra(b) as chave, b.valor, b.total_parcelas, b.parcela_atual,
           case
             when coalesce(b.total_parcelas, 0) < 2 then b.data
             when b.bruto #>> '{creditCardMetadata,purchaseDate}' ~ '^\d{4}-\d{2}-\d{2}'
               then (left(b.bruto #>> '{creditCardMetadata,purchaseDate}', 10) || 'T12:00:00Z')::timestamptz
             else b.data - make_interval(months => greatest(coalesce(b.parcela_atual, 1) - 1, 0))
           end as dia
      from base b
  ),
  livres as (
    select p.*,
           coalesce(p.chave || '|' || case when right(p.chave, 2) = '|p' then round(p.valor)::text else '' end, p.id) as compra
      from pendentes p
     where p.chave is null
        or not exists (
          select 1 from julgadas j
           where j.chave = p.chave
             and (right(p.chave, 2) <> '|p' or abs(j.valor - p.valor) <= 0.01 * p.total_parcelas + 0.001))
  )
  select distinct on (l.compra) l.id, l.chave, l.dia
    from livres l
   order by l.compra, l.parcela_atual nulls last, l.dia;
$$;
revoke execute on function public.gastos_para_classificar(uuid) from public, anon, authenticated;

-- A fila devolve também o dia (da compra, nas parceladas).
drop function if exists public.fila_classificar(int, text[], text[]);
create function public.fila_classificar(p_limite int default 50, p_ignorar text[] default '{}', p_ignorar_chaves text[] default '{}')
returns table (id text, chave text, data timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.chave, g.data
    from public.gastos_para_classificar((select auth.uid())) g
   where not (g.id = any(coalesce(p_ignorar, '{}')))
     and (g.chave is null or not (g.chave = any(coalesce(p_ignorar_chaves, '{}'))))
   order by g.data desc, g.id
   limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;
revoke execute on function public.fila_classificar(int, text[], text[]) from public, anon;
grant execute on function public.fila_classificar(int, text[], text[]) to authenticated;
