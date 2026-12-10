-- N09: "pós-processamento: canceling statement due to statement timeout" (conta com muitas transações).
-- O pós-processamento refazia, a cada sincronização, TODO o histórico: as regras de categoria (cada
-- transação × cada regra, com funções que não podem ser "embutidas" por causa do search_path) e os
-- movimentos internos. Com mais histórico, passou do tempo limite do banco.
--
-- Agora as regras são aplicadas sem chamar funções por transação × regra (~25x mais rápido) e o
-- pós-processamento só refaz o que a sincronização acabou de trazer:
--  - regras: as transações gravadas nesta sincronização (atualizado_em desde o início dela);
--  - movimentos internos: a partir de 3 dias antes da transação mais antiga que chegou agora
--    (pares procurados com 6 dias de folga, para achar o outro lado de uma transferência).
-- Mudar ou criar regra continua aplicando em tudo (aplicar_minhas_regras, chamada pelo app).
-- "Buscar o histórico de novo" regrava todo o período, então ele é todo refeito também.

-- Regras de categoria sem chamar funções por transação × regra: os textos de cada transação são
-- preparados uma vez e a comparação fica escrita aqui (mesma regra de regra_casa/regra_serve_campos).
-- Testado: mesmo resultado da versão antiga, ~25x mais rápido.
create or replace function public.aplicar_regras_desde(p_user uuid, p_desde timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with base as (
    select t.id, t.sentido, t.categoria_propria_id, t.pluggy_categoria_manual_id,
           regexp_replace(coalesce(t.descricao, ''), '\s+', ' ', 'g') as descricao,
           regexp_replace(coalesce(nullif(trim(case when t.sentido = 'saida'
                                                    then t.bruto #>> '{paymentData,receiver,name}'
                                                    else t.bruto #>> '{paymentData,payer,name}' end), ''), ''), '\s+', ' ', 'g') as nome,
           case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end as documento
      from public.transactions t
     where t.user_id = p_user
       and not t.categoria_manual
       and (p_desde is null or t.atualizado_em >= p_desde)
  ),
  regras as (
    select r.category_id, r.pluggy_categoria_id, r.campo, r.modo, r.sentido, r.texto_contem, r.criado_em,
           regexp_replace(trim(r.texto_contem), '\s+', ' ', 'g') as padrao,
           regexp_replace(r.texto_contem, '\D', '', 'g') as padrao_doc
      from public.category_rules r
     where r.user_id = p_user
  ),
  escolha as (
    select b.id, b.categoria_propria_id, b.pluggy_categoria_manual_id, m.category_id, m.pluggy_categoria_id
      from base b
      left join lateral (
        select r.category_id, r.pluggy_categoria_id
          from regras r
         where (coalesce(r.sentido, 'ambos') = 'ambos' or r.sentido = b.sentido)
           and case r.campo
                 when 'documento' then b.documento = r.padrao_doc
                 else (case when r.campo = 'nome' then b.nome else b.descricao end) <> ''
                      and case when r.modo = 'exato'
                               then lower(trim(case when r.campo = 'nome' then b.nome else b.descricao end)) = lower(r.padrao)
                               else (case when r.campo = 'nome' then b.nome else b.descricao end) ilike
                                    '%' || replace(replace(replace(r.padrao, '\', '\'), '%', '\%'), '_', '\_') || '%'
                          end
               end
         order by case r.campo when 'documento' then 0 when 'nome' then 1 else 2 end,
                  case r.modo when 'exato' then 0 else 1 end,
                  length(r.texto_contem) desc,
                  r.criado_em desc
         limit 1
      ) m on true
  )
  update public.transactions t
     set categoria_propria_id = e.category_id,
         pluggy_categoria_manual_id = e.pluggy_categoria_id
    from escolha e
   where e.id = t.id
     and (e.categoria_propria_id is distinct from e.category_id
          or e.pluggy_categoria_manual_id is distinct from e.pluggy_categoria_id);
end;
$$;
revoke execute on function public.aplicar_regras_desde(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.aplicar_regras_desde(uuid, timestamptz) to service_role;

-- A versão de sempre (todas as transações) passa a usar a rápida: criar ou mudar regra pelo app
-- (aplicar_minhas_regras) também deixa de estourar o tempo com muito histórico.
create or replace function public.aplicar_regras(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.aplicar_regras_desde(p_user, null);
end;
$$;
revoke execute on function public.aplicar_regras(uuid) from public, anon, authenticated;
grant execute on function public.aplicar_regras(uuid) to service_role;

create or replace function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inicio timestamptz;
  v_mais_antiga timestamptz;
  v_refazer timestamptz;  -- movimentos internos refeitos a partir daqui
  v_buscar timestamptz;   -- pares procurados a partir daqui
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
    return; -- nada chegou: regras e movimentos internos continuam como estavam
  end if;
  v_refazer := v_mais_antiga - interval '3 days';
  v_buscar := v_mais_antiga - interval '6 days';

  -- Regras de categoria (sua ou da Pluggy; a regra com o texto mais longo vence), só no que chegou.
  perform public.aplicar_regras_desde(p_user, v_inicio);

  -- Movimentos internos: refaz a partir de v_refazer.
  update public.transactions
     set movimento_interno = false, par_id = null
   where user_id = p_user
     and data >= v_refazer
     and (movimento_interno or par_id is not null);

  -- 1) Categoria da Pluggy: transferência para a mesma pessoa ou pagamento de fatura.
  update public.transactions t
     set movimento_interno = true
    from public.pluggy_categories c
   where t.user_id = p_user
     and t.data >= v_refazer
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
     and t.data >= v_refazer
     and a.tipo = 'BANK'
     and t.sentido = 'saida'
     and t.descricao ~* '(pagamento|pagto|pgto|pag)[^a-z]*(de )?fatura';

  -- 2) Pagamento recebido na conta do cartão.
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and t.data >= v_refazer
     and a.tipo = 'CREDIT'
     and t.sentido = 'entrada'
     and t.descricao ilike '%pagamento%';

  -- 2b) Linha "TOTAL DA FATURA" que alguns bancos (ex.: Caixa) lançam no cartão ao fechar a fatura.
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and t.data >= v_refazer
     and a.tipo = 'CREDIT'
     and t.sentido = 'saida'
     and t.descricao ~* '^\s*total\s+(da\s+)?fatura';

  -- 3) Pix/TED em que o outro lado tem o seu CPF.
  update public.transactions t
     set movimento_interno = true
   where t.user_id = p_user
     and t.data >= v_refazer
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
       and t.data >= v_buscar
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
     set movimento_interno = true, par_id = l.outro
    from lados l
   where t.id = l.id
     and t.data >= v_refazer;
end;
$$;
revoke execute on function public.pos_sincronizacao(uuid) from public, anon, authenticated;
grant execute on function public.pos_sincronizacao(uuid) to service_role;
