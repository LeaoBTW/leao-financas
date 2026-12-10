-- Categorias e subcategorias do seu jeito (pedido do dono, 09/10). Uma camada só: categoria ›
-- subcategoria, misturando as suas e as da Pluggy. Cada pessoa guarda só o que mudou:
--   item = p:<categoria sua> | g:<grupo da Pluggy> | c:<subcategoria da Pluggy>
--   pai  = categoria onde ele fica (p: ou g:); null = categoria principal
--   ordem = posição na lista; oculta = não aparece na lista de escolher (os gastos continuam)
-- Sem linha: categoria sua é principal; subcategoria da Pluggy fica no grupo dela; grupo da Pluggy é principal.

create table if not exists public.categoria_arranjo (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item text not null check (item ~ '^[pgc]:.+'),
  pai text check (pai is null or pai ~ '^[pg]:.+'),
  ordem int not null default 0,
  oculta boolean not null default false,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, item),
  check (pai is null or pai <> item)
);
alter table public.categoria_arranjo enable row level security;
create policy "dono" on public.categoria_arranjo for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.categoria_arranjo to authenticated;
grant all on public.categoria_arranjo to service_role;

-- O grupo ainda existe? (categoria sua apagada: o que estava dentro dela volta ao lugar padrão)
create or replace function public.grupo_existe(p_chave text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case left(p_chave, 2)
    when 'p:' then exists (select 1 from public.categories c where c.id::text = substr(p_chave, 3))
    when 'g:' then exists (select 1 from public.pluggy_categories c where c.id = substr(p_chave, 3) and c.pai_id is null)
    else false
  end
$$;
grant execute on function public.grupo_existe(text) to authenticated;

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
  t.categoria_conferida,

  -- Novo (09/10): categoria (do jeito que você agrupou) e subcategoria. Chaves: p:<sua>, g:<grupo da
  -- Pluggy>, c:<subcategoria da Pluggy>; "g:nenhum" = sem categoria.
  gr.grupo as grupo_chave,
  case when left(gr.grupo, 2) = 'p:' then gcp.nome else coalesce(gpc.descricao_pt, gpc.descricao, 'Sem categoria') end as grupo_nome,
  case when left(gr.grupo, 2) = 'p:' then gcp.cor end as grupo_cor,
  coalesce(case when left(it.item, 2) = 'g:' then 'c:' || substr(it.item, 3) else it.item end, 'c:nenhum') as sub_chave
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)
left join public.pluggy_categories pg on pg.id = pc.pai_id
cross join lateral (
  select case
    when t.categoria_propria_id is not null then 'p:' || t.categoria_propria_id
    when pc.id is null then null
    when pc.pai_id is null then 'g:' || pc.id
    else 'c:' || pc.id
  end as item
) it
left join public.categoria_arranjo ar on ar.user_id = t.user_id and ar.item = it.item
cross join lateral (
  select case
    when it.item is null then 'g:nenhum'
    when left(it.item, 2) = 'g:' then it.item
    -- Você mudou de lugar (o grupo precisa existir; senão, volta ao padrão).
    when ar.item is not null and (ar.pai is null or public.grupo_existe(ar.pai)) then coalesce(ar.pai, it.item)
    when left(it.item, 2) = 'p:' then it.item
    else 'g:' || pc.pai_id
  end as grupo
) gr
left join public.categories gcp on left(gr.grupo, 2) = 'p:' and gcp.id::text = substr(gr.grupo, 3)
left join public.pluggy_categories gpc on left(gr.grupo, 2) <> 'p:' and gpc.id = substr(gr.grupo, 3)
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;
