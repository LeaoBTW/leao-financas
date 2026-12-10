-- Reclassificar tudo (pedido do dono, 10/10): quando a fila de "Classificar gastos" chega a zero, a pessoa
-- pode começar uma revisão. Nada é apagado: os gastos já julgados voltam para a fila, cada um com a
-- categoria de agora, e ela mantém (direita) ou troca (esquerda). Pode fazer quantas vezes quiser.
--
-- Como funciona: reclassificar_tudo marca os gastos já julgados com categoria_revisar. Um gasto está
-- "resolvido" quando foi julgado (como antes: categoria à mão, de regra sua ou conferida) e não está
-- marcado para revisar. A fila é dos não resolvidos (compra parcelada: uma vez só, e sai quando uma
-- parcela está resolvida). Ver o gasto na fila (manter ou trocar) tira a marca. Sem revisão, a fila é
-- igual à de antes.

alter table public.transactions add column if not exists categoria_revisar boolean not null default false;
grant update (categoria_revisar) on public.transactions to authenticated;

create or replace function public.categoria_resolvida(t public.transactions)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.categoria_julgada(t) and not t.categoria_revisar
$$;

-- Mesma fila da 20261009130000, com a revisão. "revisao" = o gasto (ou outra parcela da compra) está na
-- fila só por causa da revisão (já tinha sido julgado).
drop function if exists public.fila_classificar(int, text[], text[]);
drop function if exists public.previa_regra_na_fila(text, text, text, text);
drop function if exists public.contar_para_classificar();
drop function if exists public.gastos_para_classificar(uuid);

create function public.gastos_para_classificar(p_user uuid)
returns table (id text, chave text, data timestamptz, revisao boolean)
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
       and not public.categoria_resolvida(t)
  ),
  -- Parcelas de todas as compras: uma resolvida tira a compra da fila; uma marcada põe a compra em revisão.
  parcelas as (
    select public.chave_compra(t) as chave, t.valor, public.categoria_resolvida(t) as resolvida, t.categoria_revisar as revisar
      from public.transactions t
     where t.user_id = p_user and t.total_parcelas >= 2 and t.sentido = 'saida'
  ),
  pendentes as (
    select b.id, public.chave_compra(b) as chave, b.valor, b.total_parcelas, b.parcela_atual, b.categoria_revisar as revisar,
           case
             when coalesce(b.total_parcelas, 0) < 2 then b.data
             when b.bruto #>> '{creditCardMetadata,purchaseDate}' ~ '^\d{4}-\d{2}-\d{2}'
               then (left(b.bruto #>> '{creditCardMetadata,purchaseDate}', 10) || 'T12:00:00Z')::timestamptz
             else b.data - make_interval(months => greatest(coalesce(b.parcela_atual, 1) - 1, 0))
           end as dia
      from base b
  ),
  mesma as (
    select p.id, bool_or(q.resolvida) as alguma_resolvida, bool_or(q.revisar) as alguma_revisar
      from pendentes p
      join parcelas q
        on q.chave = p.chave
       and (right(p.chave, 2) <> '|p' or abs(q.valor - p.valor) <= 0.01 * p.total_parcelas + 0.001)
     where p.chave is not null
     group by p.id
  ),
  livres as (
    select p.*,
           p.revisar or coalesce(m.alguma_revisar, false) as revisao,
           coalesce(p.chave || '|' || case when right(p.chave, 2) = '|p' then round(p.valor)::text else '' end, p.id) as compra
      from pendentes p
      left join mesma m on m.id = p.id
     where not coalesce(m.alguma_resolvida, false)
  )
  select distinct on (l.compra) l.id, l.chave, l.dia, l.revisao
    from livres l
   order by l.compra, l.parcela_atual nulls last, l.dia;
$$;
revoke execute on function public.gastos_para_classificar(uuid) from public, anon, authenticated;

create function public.fila_classificar(p_limite int default 50, p_ignorar text[] default '{}', p_ignorar_chaves text[] default '{}')
returns table (id text, chave text, data timestamptz, revisao boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.chave, g.data, g.revisao
    from public.gastos_para_classificar((select auth.uid())) g
   where not (g.id = any(coalesce(p_ignorar, '{}')))
     and (g.chave is null or not (g.chave = any(coalesce(p_ignorar_chaves, '{}'))))
   order by g.data desc, g.id
   limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;
revoke execute on function public.fila_classificar(int, text[], text[]) from public, anon;
grant execute on function public.fila_classificar(int, text[], text[]) to authenticated;

create function public.contar_para_classificar()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.gastos_para_classificar((select auth.uid()));
$$;
revoke execute on function public.contar_para_classificar() from public, anon;
grant execute on function public.contar_para_classificar() to authenticated;

create function public.previa_regra_na_fila(p_campo text, p_modo text, p_texto text, p_sentido text default 'ambos')
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
    from public.gastos_para_classificar((select auth.uid())) g
    join public.transactions t on t.id = g.id
   where length(trim(coalesce(p_texto, ''))) > 0
     and public.regra_serve_campos(p_campo, p_modo, p_texto, p_sentido, t);
$$;
revoke execute on function public.previa_regra_na_fila(text, text, text, text) from public, anon;
grant execute on function public.previa_regra_na_fila(text, text, text, text) to authenticated;

-- Começa (ou recomeça) a revisão: os gastos já julgados voltam para a fila. Devolve quantos há na fila.
create or replace function public.reclassificar_tudo()
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sem usuário.';
  end if;
  update public.transactions t
     set categoria_revisar = true
   where t.user_id = (select auth.uid())
     and t.sentido = 'saida'
     and not t.categoria_revisar
     and public.categoria_julgada(t);
  return (select count(*)::int from public.gastos_para_classificar((select auth.uid())));
end;
$$;
revoke execute on function public.reclassificar_tudo() from public, anon;
grant execute on function public.reclassificar_tudo() to authenticated;

-- Marca (ou desmarca, no "desfazer") um gasto como conferido; numa compra parcelada, todas as parcelas.
-- p_revisao = o gasto estava na fila só pela revisão: marcar só tira a marca de revisar (o julgamento de
-- antes continua, mesmo que a pessoa tenha trocado a categoria); desmarcar põe a marca de volta.
drop function if exists public.conferir_categoria(text, boolean);
create function public.conferir_categoria(p_transacao text, p_conferida boolean default true, p_revisao boolean default false)
returns setof text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ref public.transactions;
  v_chave text;
  v_valor numeric;
  v_conferida boolean := coalesce(p_conferida, true);
  v_revisao boolean := coalesce(p_revisao, false);
begin
  select t.* into v_ref
    from public.transactions t
   where t.id = p_transacao and t.user_id = (select auth.uid());
  if v_ref.id is null then
    return;
  end if;
  v_chave := public.chave_compra(v_ref);
  v_valor := case when right(v_chave, 2) = '|p' then v_ref.valor end;
  return query
    update public.transactions t
       set categoria_conferida = case when v_revisao then t.categoria_conferida else v_conferida end,
           categoria_revisar = case when v_revisao then not v_conferida else false end
     where t.user_id = (select auth.uid())
       and (t.id = p_transacao
            or (v_chave is not null and t.total_parcelas >= 2 and public.mesma_compra(t, v_chave, v_valor)))
    returning t.id;
end;
$$;
revoke execute on function public.conferir_categoria(text, boolean, boolean) from public, anon;
grant execute on function public.conferir_categoria(text, boolean, boolean) to authenticated;
