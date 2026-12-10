-- =====================================================================
-- Quem pagou e quem recebeu: nome, CPF/CNPJ, banco, agência e conta
-- =====================================================================
-- A sincronização já guarda o JSON original de cada transação ("bruto").
-- Esta view só passa a mostrar o que estava lá dentro, então vale também
-- para tudo o que já foi baixado, sem sincronizar de novo.
-- O que vem depende do banco: no Open Finance o CPF/CNPJ e a conta do outro
-- lado costumam vir; o nome, às vezes; a chave Pix, nunca.

drop view public.v_transacoes;
create view public.v_transacoes with (security_invoker = true) as
select
  t.id, t.account_id, t.data, t.descricao, t.valor, t.sentido, t.status,
  t.forma_pagamento, t.parcela_atual, t.total_parcelas, t.valor_total_compra,
  t.fatura_id, t.estabelecimento, t.par_id, t.manual, t.recorrencia_id,
  t.categoria_propria_id, t.categoria_manual, t.pluggy_categoria_id,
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
  nullif(trim(t.bruto #>> '{creditCardMetadata,cardNumber}'), '') as cartao_final
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = t.pluggy_categoria_id
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;
