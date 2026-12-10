-- =====================================================================
-- Corrigir a categoria automática da Pluggy
-- =====================================================================
-- Quando a Pluggy classifica errado, você escolhe a certa entre as categorias
-- dela. A escolha fica numa coluna própria, que a sincronização não sobrescreve.
-- Regras ("toda descrição com X") também podem apontar para uma categoria da Pluggy.

alter table public.transactions
  add column pluggy_categoria_manual_id text references public.pluggy_categories (id) on delete set null;
grant update (pluggy_categoria_manual_id) on public.transactions to authenticated;

-- Regra aponta para uma categoria sua OU para uma da Pluggy.
alter table public.category_rules
  alter column category_id drop not null,
  add column pluggy_categoria_id text references public.pluggy_categories (id) on delete cascade,
  add constraint regra_com_um_destino check ((category_id is null) <> (pluggy_categoria_id is null));

-- Aplica as regras nas transações sem categoria escolhida à mão.
create or replace function public.aplicar_regras(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with escolha as (
    select t.id,
           (select r
              from public.category_rules r
             where r.user_id = t.user_id
               and t.descricao ilike '%' || r.texto_contem || '%'
             order by length(r.texto_contem) desc, r.criado_em desc
             limit 1) as r
      from public.transactions t
     where t.user_id = p_user
       and not t.categoria_manual
  )
  update public.transactions t
     set categoria_propria_id = (e.r).category_id,
         pluggy_categoria_manual_id = (e.r).pluggy_categoria_id
    from escolha e
   where e.id = t.id
     and (t.categoria_propria_id is distinct from (e.r).category_id
          or t.pluggy_categoria_manual_id is distinct from (e.r).pluggy_categoria_id);
end;
$$;
revoke execute on function public.aplicar_regras(uuid) from public, anon, authenticated;
grant execute on function public.aplicar_regras(uuid) to service_role;

create or replace function public.aplicar_minhas_regras()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.aplicar_regras((select auth.uid()));
end;
$$;
revoke execute on function public.aplicar_minhas_regras() from public, anon;
grant execute on function public.aplicar_minhas_regras() to authenticated;

-- Pós-sincronização: igual à anterior, mas usando aplicar_regras e a categoria corrigida.
create or replace function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.marcar_contas_duplicadas(p_user);

  -- Regras de categoria (sua ou da Pluggy; a regra com o texto mais longo vence).
  perform public.aplicar_regras(p_user);

  -- Movimentos internos: recalcula do zero.
  update public.transactions
     set movimento_interno = false, par_id = null
   where user_id = p_user
     and (movimento_interno or par_id is not null);

  -- 1) Categoria da Pluggy: transferência para a mesma pessoa ou pagamento de fatura.
  update public.transactions t
     set movimento_interno = true
    from public.pluggy_categories c
   where t.user_id = p_user
     and c.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)
     and (c.descricao ilike '%same person%'
          or c.descricao ilike '%credit card payment%'
          or c.pai_descricao ilike '%same person%');

  -- 1b) Pagamento de fatura saindo da conta corrente (a Pluggy às vezes categoriza como "Transfers").
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and a.tipo = 'BANK'
     and t.sentido = 'saida'
     and t.descricao ~* '(pagamento|pgto|pag)[^a-z]*(de )?fatura';

  -- 2) Pagamento recebido na conta do cartão.
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and a.tipo = 'CREDIT'
     and t.sentido = 'entrada'
     and t.descricao ilike '%pagamento%';

  -- 3) Pix/TED em que o outro lado tem o seu CPF.
  update public.transactions t
     set movimento_interno = true
   where t.user_id = p_user
     and exists (
       select 1 from public.accounts a
        where a.user_id = p_user
          and a.titular_documento is not null
          and a.titular_documento = case when t.sentido = 'saida'
                                         then t.recebedor_documento
                                         else t.pagador_documento end);

  -- 4) Pares: saída numa conta e entrada de mesmo valor em outra conta sua, em até 2 dias.
  with candidatas as (
    select t.id, t.account_id, t.data, t.valor, t.sentido
      from public.transactions t
      join public.accounts a on a.id = t.account_id
     where t.user_id = p_user
       and a.tipo = 'BANK'
       and a.duplicada_de is null
       and not a.manual
       and (t.forma_pagamento in ('pix', 'transferencia')
            or t.descricao ~* '(pix|ted|doc|transf)')
       -- se a Pluggy informa o outro lado e ele não é você, não é transferência entre suas contas
       and not exists (
         select 1
           where (case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end) is not null
             and (case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end)
                 not in (select d.titular_documento from public.accounts d
                          where d.user_id = p_user and d.titular_documento is not null))
  ),
  por_saida as (
    select distinct on (s.id) s.id as saida_id, e.id as entrada_id,
           abs(extract(epoch from e.data - s.data)) as distancia
      from candidatas s
      join candidatas e
        on s.sentido = 'saida'
       and e.sentido = 'entrada'
       and e.account_id <> s.account_id
       and e.valor = s.valor
       and e.data between s.data - interval '1 day' and s.data + interval '2 days'
     order by s.id, distancia
  ),
  pares as (
    select distinct on (entrada_id) saida_id, entrada_id
      from por_saida
     order by entrada_id, distancia
  ),
  lados as (
    select saida_id as id, entrada_id as outro from pares
    union all
    select entrada_id, saida_id from pares
  )
  update public.transactions t
     set movimento_interno = true, par_id = l.outro
    from lados l
   where t.id = l.id;
end;
$$;

-- View: a categoria efetiva é a corrigida por você, se houver; senão a da Pluggy.
drop view public.v_transacoes;
create view public.v_transacoes with (security_invoker = true) as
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
  nullif(trim(t.bruto #>> '{creditCardMetadata,cardNumber}'), '') as cartao_final
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;
