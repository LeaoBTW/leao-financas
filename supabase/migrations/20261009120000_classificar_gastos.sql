-- Classificar gastos (pedido do dono, 09/10): fila de gastos com a categoria automática da Pluggy
-- que ninguém conferiu ainda. No app: Início › Classificar gastos, um cartão por vez (direita = está
-- certa, esquerda = escolher outra).
--
-- Entra na fila: gasto (saída) confirmado, que não é pagamento de fatura, total da fatura, ajuste,
-- estorno, transferência entre suas contas nem investimento; sem categoria escolhida à mão, sem
-- categoria vinda de uma regra sua e ainda não conferido. Compra parcelada entra uma vez só
-- (e sai inteira, inclusive as parcelas que ainda vão chegar).

alter table public.transactions add column if not exists categoria_conferida boolean not null default false;
grant update (categoria_conferida) on public.transactions to authenticated;

-- A view ganha a coluna no fim (o resto igual à 20261008120000).
create or replace view public.v_transacoes with (security_invoker = true) as
select
  t.id, t.account_id, t.data, t.descricao, t.valor, t.sentido, t.status,
  t.forma_pagamento, t.parcela_atual, t.total_parcelas, t.valor_total_compra,
  t.fatura_id, t.estabelecimento, t.par_id, t.manual, t.recorrencia_id,
  t.categoria_propria_id, t.categoria_manual,
  coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id) as pluggy_categoria_id,
  t.pluggy_categoria_id as pluggy_categoria_original_id,
  t.pluggy_categoria_manual_id,
  t.movimento_interno, t.movimento_interno_manual,
  coalesce(t.movimento_interno_manual, t.movimento_interno) as interno,
  a.tipo as conta_tipo, a.subtipo as conta_subtipo,
  coalesce(a.apelido, a.nome) as conta_nome,
  case when a.manual then 'Manual' else coalesce(c.apelido, c.banco) end as banco,
  cp.icone as categoria_icone, cp.cor as categoria_cor,
  coalesce(pc.pai_id, pc.id) as pluggy_grupo_id,
  coalesce(pg.descricao_pt, pg.descricao, pc.descricao_pt, pc.descricao) as pluggy_grupo_nome,
  coalesce(cp.nome, pc.descricao_pt, pc.descricao, 'Sem categoria') as categoria_nome,

  -- Quem pagou
  nullif(trim(t.bruto #>> '{paymentData,payer,name}'), '') as pagador_nome,
  t.pagador_documento,
  nullif(trim(coalesce(t.bruto #>> '{paymentData,payer,routingNumber}', t.bruto #>> '{paymentData,payer,routingNumberISPB}')), '') as pagador_banco,
  nullif(trim(t.bruto #>> '{paymentData,payer,branchNumber}'), '') as pagador_agencia,
  nullif(trim(t.bruto #>> '{paymentData,payer,accountNumber}'), '') as pagador_conta,

  -- Quem recebeu
  nullif(trim(t.bruto #>> '{paymentData,receiver,name}'), '') as recebedor_nome,
  t.recebedor_documento,
  nullif(trim(coalesce(t.bruto #>> '{paymentData,receiver,routingNumber}', t.bruto #>> '{paymentData,receiver,routingNumberISPB}')), '') as recebedor_banco,
  nullif(trim(t.bruto #>> '{paymentData,receiver,branchNumber}'), '') as recebedor_agencia,
  nullif(trim(t.bruto #>> '{paymentData,receiver,accountNumber}'), '') as recebedor_conta,

  -- Detalhes do pagamento
  nullif(upper(trim(t.bruto #>> '{paymentData,paymentMethod}')), '') as pagamento_metodo,
  nullif(trim(t.bruto #>> '{paymentData,reason}'), '') as pagamento_mensagem,
  nullif(trim(t.bruto #>> '{paymentData,referenceNumber}'), '') as pagamento_referencia,
  nullif(trim(t.bruto #>> '{paymentData,boletoMetadata,digitableLine}'), '') as boleto_linha,

  -- Estabelecimento (compras no cartão)
  nullif(trim(t.bruto #>> '{merchant,businessName}'), '') as estabelecimento_razao,
  nullif(regexp_replace(coalesce(t.bruto #>> '{merchant,cnpj}', ''), '\D', '', 'g'), '') as estabelecimento_documento,
  nullif(trim(t.bruto #>> '{creditCardMetadata,cardNumber}'), '') as cartao_final,

  -- Feitos por você
  t.anotacao,
  coalesce((select array_agg(g.tag_id order by g.criado_em) from public.transacao_tags g where g.transaction_id = t.id), '{}') as tags,

  -- Novo (07/10): dia da compra informado pelo banco (cartão), para mostrar a compra parcelada uma vez só.
  case when t.bruto #>> '{creditCardMetadata,purchaseDate}' ~ '^\d{4}-\d{2}-\d{2}'
       then left(t.bruto #>> '{creditCardMetadata,purchaseDate}', 10)::date end as data_compra,

  -- Novo (08/10): o que o lançamento é (compra, estorno, pagamento_fatura, investimento...).
  t.natureza,

  -- Novo (09/10): você conferiu a categoria automática em "Classificar gastos".
  t.categoria_conferida
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;

-- Um gasto que já foi "julgado": categoria à mão, categoria de uma regra sua ou conferido.
create or replace function public.categoria_julgada(t public.transactions)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select t.categoria_manual or t.categoria_conferida
      or t.categoria_propria_id is not null or t.pluggy_categoria_manual_id is not null
$$;

-- Os gastos da fila (uma linha por gasto; a compra parcelada vem uma vez só, pela parcela mais
-- recente já lançada). chave = chave da compra parcelada (null para os outros).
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
  parcelas as (
    select public.chave_compra(t) as chave, t.valor, t.total_parcelas, public.categoria_julgada(t) as julgada
      from public.transactions t
     where t.user_id = p_user and t.total_parcelas >= 2 and t.sentido = 'saida'
  ),
  julgadas as (
    select p.chave, p.valor, p.total_parcelas from parcelas p where p.julgada
  ),
  pendentes as (
    select b.id, public.chave_compra(b) as chave, b.valor, b.total_parcelas, b.data
      from base b
  ),
  livres as (
    select p.*
      from pendentes p
     where p.chave is null
        or not exists (
          select 1 from julgadas j
           where j.chave = p.chave
             and (right(p.chave, 2) <> '|p' or abs(j.valor - p.valor) <= 0.01 * p.total_parcelas + 0.001))
  )
  select distinct on (coalesce(l.chave || '|' || case when right(l.chave, 2) = '|p' then round(l.valor)::text else '' end, l.id))
         l.id, l.chave, l.data
    from livres l
   order by coalesce(l.chave || '|' || case when right(l.chave, 2) = '|p' then round(l.valor)::text else '' end, l.id), l.data desc;
$$;
revoke execute on function public.gastos_para_classificar(uuid) from public, anon, authenticated;

-- Para o app: os próximos (até p_limite) mais recentes, sem os que você já viu nesta rodada.
create or replace function public.fila_classificar(p_limite int default 50, p_ignorar text[] default '{}', p_ignorar_chaves text[] default '{}')
returns table (id text, chave text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.chave
    from public.gastos_para_classificar((select auth.uid())) g
   where not (g.id = any(coalesce(p_ignorar, '{}')))
     and (g.chave is null or not (g.chave = any(coalesce(p_ignorar_chaves, '{}'))))
   order by g.data desc, g.id
   limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;
revoke execute on function public.fila_classificar(int, text[], text[]) from public, anon;
grant execute on function public.fila_classificar(int, text[], text[]) to authenticated;

-- Quantos faltam (bloco do Início).
create or replace function public.contar_para_classificar()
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

-- Quantos gastos da fila uma regra pegaria (o "tem mais desse estabelecimento?" ao aceitar).
create or replace function public.previa_regra_na_fila(p_campo text, p_modo text, p_texto text, p_sentido text default 'ambos')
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

-- Marca (ou desmarca, no "desfazer") um gasto como conferido; numa compra parcelada, todas as parcelas.
create or replace function public.conferir_categoria(p_transacao text, p_conferida boolean default true)
returns setof text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ref public.transactions;
  v_chave text;
  v_valor numeric;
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
       set categoria_conferida = coalesce(p_conferida, true)
     where t.user_id = (select auth.uid())
       and (t.id = p_transacao
            or (v_chave is not null and t.total_parcelas >= 2 and public.mesma_compra(t, v_chave, v_valor)))
    returning t.id;
end;
$$;
revoke execute on function public.conferir_categoria(text, boolean) from public, anon;
grant execute on function public.conferir_categoria(text, boolean) to authenticated;
