-- Etapa 2 da "natureza" das transações (decisões do dono, 08/10). Uma regra só, aqui no servidor,
-- diz o que cada lançamento é; o app só lê. Medida antes nos dados das três contas (etapa 1,
-- scripts/comparar-natureza.mts).
--
--   compra            saída no cartão
--   estorno           crédito no cartão que não é pagamento (abate o gasto do mês)
--   pagamento_fatura  pagamento da fatura (saindo da conta ou entrando no cartão)
--   total_fatura      linha "TOTAL DA FATURA" que alguns bancos lançam (Caixa)
--   ajuste            centavos de "AJUSTE ..." no cartão (Caixa)
--   transferencia     entre contas suas (mesma pessoa, CPF do titular, par saída/entrada)
--   investimento      aplicar/resgatar (CDB, LCI, cofrinho, aplicação automática...)
--   entrada / saida   o resto da conta: renda (inclusive INSS, FGTS, rendimentos) e gastos
--
-- Ficam fora das somas do mês: pagamento_fatura, total_fatura, ajuste, transferencia, investimento.
-- movimento_interno continua existindo e passa a seguir a natureza (app antigo continua certo).
-- A escolha manual (movimento_interno_manual) continua vencendo, como antes.

alter table public.transactions add column if not exists natureza text
  check (natureza in ('compra', 'estorno', 'pagamento_fatura', 'total_fatura', 'ajuste', 'transferencia', 'investimento', 'entrada', 'saida'));

-- Natureza que dá para saber só pela própria transação (sem olhar as outras).
-- Mesma regra de natureza() em scripts/comparar-natureza.mts.
create or replace function public.natureza_basica(p_tipo_conta text, p_sentido text, p_descricao text, p_valor numeric, p_categoria text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_tipo_conta = 'CREDIT' then
      case
        when p_sentido = 'saida' and coalesce(p_descricao, '') ~* '^\s*total\s+(da\s+)?fatura' then 'total_fatura'
        when p_sentido = 'saida' then 'compra'
        when p_categoria = '05100000' then 'pagamento_fatura'
        when coalesce(p_descricao, '') ~* '\m(pgto|pagto|pagamento)\M' and coalesce(p_descricao, '') !~* 'estorno' then 'pagamento_fatura'
        when p_valor < 1 and coalesce(p_descricao, '') ~* 'ajuste' then 'ajuste'
        else 'estorno'
      end
    when p_sentido = 'saida'
         and (p_categoria = '05100000'
              or coalesce(p_descricao, '') ~* '(pagamento|pagto|pgto|pag)[^a-z]*(de )?fatura|fatura\s+(do\s+)?cart|pagamento\s+(de\s+)?cart[aã]o')
      then 'pagamento_fatura'
    -- Aplicar/resgatar: grupo Investimentos da Pluggy, menos rendimentos (03060000) e aposentadoria/INSS (03070000), que são renda.
    when (coalesce(p_categoria, '') ~ '^030[0-5]' and p_categoria not in ('03060000', '03070000'))
         or coalesce(p_descricao, '') ~* 'aplica[cç][aã]o|aplic\M|resgate|\mcdb\M|\mrdb\M|\mlci\M|\mlca\M|cofrinho|caixinha|tesouro|poupan[cç]a|investimento|porquinho'
      then 'investimento'
    when coalesce(p_categoria, '') like '04%' then 'transferencia' -- "mesma pessoa" na Pluggy
    when p_sentido = 'entrada' then 'entrada'
    else 'saida'
  end;
$$;

-- Ao gravar (sincronização ou lançamento manual): natureza básica. A sincronização refina depois
-- (CPF do titular, pares entre contas).
create or replace function public.preencher_natureza()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_basica text := public.natureza_basica(
    (select a.tipo from public.accounts a where a.id = new.account_id),
    new.sentido, new.descricao, new.valor, coalesce(new.pluggy_categoria_manual_id, new.pluggy_categoria_id));
begin
  -- Já era transferência (CPF do titular ou par entre contas) e só mudou a categoria, por exemplo:
  -- continua transferência; a próxima sincronização confere de novo.
  if tg_op = 'UPDATE' and old.natureza = 'transferencia' and v_basica in ('entrada', 'saida') then
    new.natureza := 'transferencia';
  else
    new.natureza := v_basica;
  end if;
  return new;
end;
$$;
drop trigger if exists transacoes_natureza on public.transactions;
create trigger transacoes_natureza
  before insert or update of descricao, sentido, valor, account_id, pluggy_categoria_id, pluggy_categoria_manual_id
  on public.transactions
  for each row execute function public.preencher_natureza();

-- Natureza completa e movimento_interno de um usuário a partir de uma data (a sincronização chama
-- com a janela do que chegou; a migração chama com todo o histórico).
create or replace function public.classificar_transacoes(p_user uuid, p_desde timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buscar timestamptz := p_desde - interval '3 days'; -- pares procurados com folga
begin
  -- 1) Básica.
  update public.transactions t
     set natureza = public.natureza_basica(a.tipo, t.sentido, t.descricao, t.valor, coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)),
         par_id = null
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and t.data >= p_desde;

  -- 2) Pix/TED em que o outro lado tem o seu CPF (só conta corrente; renda e gasto viram transferência).
  update public.transactions t
     set natureza = 'transferencia'
   where t.user_id = p_user
     and t.data >= p_desde
     and t.natureza in ('entrada', 'saida')
     and exists (
       select 1 from public.accounts a
        where a.user_id = p_user
          and a.titular_documento is not null
          and a.titular_documento = case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end);

  -- 3) Pares: saída numa conta e entrada de mesmo valor em outra conta sua, em até 2 dias.
  with candidatas as (
    select t.id, t.account_id, t.data, t.valor, t.sentido
      from public.transactions t
      join public.accounts a on a.id = t.account_id
     where t.user_id = p_user
       and t.data >= v_buscar
       and t.natureza in ('entrada', 'saida', 'transferencia')
       and a.tipo = 'BANK'
       and a.duplicada_de is null
       and not a.manual
       and (t.forma_pagamento in ('pix', 'transferencia')
            or t.descricao ~* '(pix|ted|doc|transf)')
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
     set natureza = 'transferencia', par_id = l.outro
    from lados l
   where t.id = l.id
     and t.data >= p_desde;

  -- 4) movimento_interno segue a natureza (fora das somas do mês).
  update public.transactions t
     set movimento_interno = t.natureza in ('pagamento_fatura', 'total_fatura', 'ajuste', 'transferencia', 'investimento')
   where t.user_id = p_user
     and t.data >= p_desde
     and t.movimento_interno is distinct from (t.natureza in ('pagamento_fatura', 'total_fatura', 'ajuste', 'transferencia', 'investimento'));
end;
$$;
revoke execute on function public.classificar_transacoes(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.classificar_transacoes(uuid, timestamptz) to service_role;

-- Pós-sincronização: igual à de 20261007140000, com os movimentos internos trocados pela natureza.
create or replace function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inicio timestamptz;
  v_mais_antiga timestamptz;
begin
  perform public.marcar_contas_duplicadas(p_user);

  -- Compras parceladas com categoria escolhida para a compra inteira: só as parcelas que chegaram
  -- depois da escolha herdam (uma parcela que você voltou para o automático continua assim).
  update public.transactions t
     set categoria_propria_id = cc.category_id,
         pluggy_categoria_manual_id = cc.pluggy_categoria_id,
         categoria_manual = true
    from public.compras_categoria cc
   where t.user_id = p_user
     and cc.user_id = p_user
     and not t.categoria_manual
     and t.total_parcelas >= 2
     and t.criado_em > cc.herdado_ate
     and public.mesma_compra(t, cc.chave, cc.valor_parcela);
  update public.compras_categoria set herdado_ate = now() where user_id = p_user;

  -- O que esta sincronização gravou: desde o início dela (sync_log "rodando"), com 5 min de folga.
  select coalesce(max(s.inicio), now() - interval '1 hour') - interval '5 minutes'
    into v_inicio
    from public.sync_log s
   where s.user_id = p_user
     and s.status = 'rodando'
     and s.inicio > now() - interval '1 hour';

  select min(t.data) into v_mais_antiga
    from public.transactions t
   where t.user_id = p_user
     and t.atualizado_em >= v_inicio;
  if v_mais_antiga is null then
    return; -- nada chegou
  end if;

  -- Regras de categoria (sua ou da Pluggy; a regra com o texto mais longo vence), só no que chegou.
  perform public.aplicar_regras_desde(p_user, v_inicio);

  -- Natureza e movimentos internos a partir de 3 dias antes do mais antigo que chegou.
  perform public.classificar_transacoes(p_user, v_mais_antiga - interval '3 days');
end;
$$;
revoke execute on function public.pos_sincronizacao(uuid) from public, anon, authenticated;
grant execute on function public.pos_sincronizacao(uuid) to service_role;

-- Pagamento da fatura do cartão manual (M7): já nasce como pagamento de fatura (o gatilho cuida, pela descrição).

-- A view que o app lê ganha a coluna natureza (no fim, sem mudar as outras).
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
  t.natureza
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;

-- Classifica todo o histórico agora.
do $$
declare
  u record;
begin
  for u in select distinct t.user_id from public.transactions t loop
    perform public.classificar_transacoes(u.user_id, '-infinity'::timestamptz);
  end loop;
end;
$$;
