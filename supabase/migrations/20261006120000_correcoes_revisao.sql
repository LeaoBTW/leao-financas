-- =====================================================================
-- Correções da revisão de código (revisão interna)
-- =====================================================================
-- R002  conta duplicada: a principal passa a ser a de uma conexão que ainda entrega dados;
--       na troca, as transações e o que você fez nelas vão para a nova principal.
-- R003  conta que volta a valer (ou nunca foi baixada) busca o histórico inteiro.
-- R017  lançamento que muda de id (pendente -> confirmado) leva junto categoria, comprovantes e acertos.
-- R040  compra parcelada sem valor total: chave sem o total + parcela com tolerância de centavos.
-- R041  recorrências: duas execuções ao mesmo tempo não duplicam lançamentos.
-- R042  "Só esta parcela" não é desfeito pela herança da categoria da compra.
-- R043  "PAGTO FATURA" também é pagamento de fatura.
-- R044  apagar uma categoria devolve as transações dela para as regras automáticas.
-- R005/R082  estabelecimento recalculado com a regra certa (só troca quando há intermediador).
-- R083  índice em par_id (apagar muitas transações ficava lento).
-- R050  regra "contém" ignora espaços repetidos.
-- R019  cartão: a chave de conta duplicada leva o banco (o final do cartão se repete entre bancos).

-- ---------- Contas: pedir o histórico inteiro na próxima sincronização ----------
alter table public.accounts add column if not exists buscar_completo boolean not null default false;

-- ---------- R083 ----------
create index if not exists transactions_par_idx on public.transactions (par_id) where par_id is not null;

-- ---------- R017: limpeza levando os dados manuais para a transação nova ----------
create or replace function public.remover_transacoes_ausentes(p_account text, p_desde timestamptz, p_ids text[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd int;
  r record;
  v_alvo text;
begin
  -- Transações que vão sumir mas têm algo feito por você: procura a mesma transação com o id novo
  -- (mesma conta, valor e sentido, até 4 dias de diferença) e passa tudo para ela.
  for r in
    select t.*
      from public.transactions t
     where t.account_id = p_account
       and t.data >= p_desde + interval '1 day'
       and not (t.id = any (coalesce(p_ids, '{}')))
       and (t.categoria_manual
            or t.pluggy_categoria_manual_id is not null
            or t.movimento_interno_manual is not null
            or exists (select 1 from public.comprovantes c where c.transaction_id = t.id)
            or exists (select 1 from public.acertos_pagamentos p where p.transaction_id = t.id))
  loop
    select n.id into v_alvo
      from public.transactions n
     where n.account_id = p_account
       and n.id = any (coalesce(p_ids, '{}'))
       and n.id <> r.id
       and n.valor = r.valor
       and n.sentido = r.sentido
       and abs(extract(epoch from (n.data - r.data))) <= 4 * 86400
       and not n.categoria_manual
       and n.pluggy_categoria_manual_id is null
       and n.movimento_interno_manual is null
       and not exists (select 1 from public.comprovantes c where c.transaction_id = n.id)
       and not exists (select 1 from public.acertos_pagamentos p where p.transaction_id = n.id)
     order by (n.criado_em > now() - interval '1 hour') desc,
              (lower(coalesce(n.descricao, '')) = lower(coalesce(r.descricao, ''))) desc,
              abs(extract(epoch from (n.data - r.data)))
     limit 1;
    if v_alvo is not null then
      update public.transactions
         set categoria_propria_id = r.categoria_propria_id,
             pluggy_categoria_manual_id = r.pluggy_categoria_manual_id,
             categoria_manual = r.categoria_manual,
             movimento_interno_manual = r.movimento_interno_manual
       where id = v_alvo;
      update public.comprovantes set transaction_id = v_alvo where transaction_id = r.id;
      update public.acertos_pagamentos set transaction_id = v_alvo where transaction_id = r.id;
    end if;
  end loop;

  delete from public.transactions
  where account_id = p_account
    and data >= p_desde + interval '1 day'
    and not (id = any (coalesce(p_ids, '{}')));
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;
revoke execute on function public.remover_transacoes_ausentes(text, timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.remover_transacoes_ausentes(text, timestamptz, text[]) to service_role;

-- ---------- R002/R003: escolha da conta principal entre duplicadas ----------
create or replace function public.marcar_contas_duplicadas(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  -- Principal: a conta de uma conexão que entregou dados nos últimos 7 dias; entre essas,
  -- a que já era principal (não fica trocando); depois a mais antiga.
  for r in
    with base as (
      -- "Viva": a conexão entregou dados nos últimos 7 dias E esta conta veio junto (uma conta que saiu
      -- do consentimento não é atualizada, mesmo com a conexão viva por causa das outras contas).
      select a.id, a.chave_dedup, a.duplicada_de, a.criado_em,
             coalesce(c.pluggy_atualizado_em > now() - interval '7 days', false)
               and a.atualizado_em > now() - interval '7 days' as viva,
             lower(btrim(coalesce(c.banco, ''))) as banco
        from public.accounts a
        left join public.connections c on c.id = a.connection_id
       where a.user_id = p_user
    ),
    com_atual as (
      -- Banco da principal de hoje: só troca de principal entre contas do mesmo banco. Chave igual com
      -- bancos diferentes (ex.: dois cartões com o mesmo final, R019) nunca leva o histórico de um para o outro.
      select b.*,
             first_value(banco) over (partition by chave_dedup order by (duplicada_de is null) desc, criado_em, id) as banco_atual
        from base b
    ),
    ranqueadas as (
      select id, duplicada_de,
             first_value(id) over (partition by chave_dedup
                                   order by (viva and banco = banco_atual) desc, (duplicada_de is null) desc, criado_em, id) as principal
        from com_atual
    )
    select id, duplicada_de as antes, nullif(principal, id) as depois
      from ranqueadas
     where duplicada_de is distinct from nullif(principal, id)
     order by (nullif(principal, id) is null) desc -- primeiro as que viram principal
  loop
    if r.depois is null then
      -- Virou principal: as transações dela foram apagadas enquanto era duplicada.
      update public.accounts set duplicada_de = null, buscar_completo = true where id = r.id;
    else
      if r.antes is null then
        -- Deixou de ser principal: o histórico e o que você fez nele vão para a nova principal.
        -- As que a nova conexão trouxer de novo são trocadas pela limpeza (R017), que leva
        -- categoria, comprovantes e acertos para elas; as mais antigas ficam como histórico.
        update public.transactions set account_id = r.depois where account_id = r.id;
        update public.metas set account_id = r.depois where account_id = r.id;
        -- Faturas mais antigas que as que a nova conexão tem: vão junto (senão os meses antigos perdem a fatura do banco).
        update public.faturas f
           set account_id = r.depois
         where f.account_id = r.id
           and f.vencimento < coalesce((select min(n.vencimento) from public.faturas n where n.account_id = r.depois), 'infinity'::date);
        update public.compras_categoria
           set chave = r.depois || substr(chave, length(r.id) + 1)
         where user_id = p_user and chave like r.id || '|%';
        update public.accounts n
           set apelido = coalesce(n.apelido, o.apelido),
               oculta = n.oculta or o.oculta,
               buscar_completo = true
          from public.accounts o
         where n.id = r.depois and o.id = r.id;
      end if;
      update public.accounts set duplicada_de = r.depois where id = r.id;
    end if;
  end loop;

  delete from public.transactions t
   using public.accounts a
   where a.id = t.account_id
     and a.user_id = p_user
     and a.duplicada_de is not null;
end;
$$;
revoke execute on function public.marcar_contas_duplicadas(uuid) from public, anon, authenticated;
grant execute on function public.marcar_contas_duplicadas(uuid) to service_role;

-- ---------- R040/R042: compras parceladas ----------
-- Chave antiga, só para converter o que já está guardado.
create or replace function public.chave_compra_v1(t public.transactions)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when t.total_parcelas is null or t.total_parcelas < 2 or t.sentido <> 'saida' then null
    else t.account_id || '|' ||
         btrim(regexp_replace(
           regexp_replace(lower(coalesce(t.descricao, '')),
                          '(parc(ela)?\.?\s*)?\d{1,2}\s*(/|de)\s*\d{1,2}', ' ', 'g'),
           '[^a-z0-9]+', ' ', 'g')) || '|' ||
         t.total_parcelas || '|' ||
         round(coalesce(t.valor_total_compra, t.valor * t.total_parcelas))::bigint
  end
$$;

-- Cartão + descrição sem o número da parcela + nº de parcelas + total em reais (quando o banco informa).
-- Sem o total ("|p"), a compra é reconhecida pelo valor da parcela com tolerância (mesma_compra):
-- a 1ª parcela pode ter até (n−1) centavos a mais que as outras.
create or replace function public.chave_compra(t public.transactions)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when t.total_parcelas is null or t.total_parcelas < 2 or t.sentido <> 'saida' then null
    else t.account_id || '|' ||
         btrim(regexp_replace(
           regexp_replace(lower(coalesce(t.descricao, '')),
                          '(parc(ela)?\.?\s*)?\d{1,2}\s*(/|de)\s*\d{1,2}', ' ', 'g'),
           '[^a-z0-9]+', ' ', 'g')) || '|' ||
         t.total_parcelas || '|' ||
         case when t.valor_total_compra is not null then round(t.valor_total_compra)::bigint::text else 'p' end
  end
$$;

create or replace function public.mesma_compra(t public.transactions, p_chave text, p_valor numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.chave_compra(t) = p_chave
     and (p_valor is null or right(p_chave, 2) <> '|p'
          or abs(t.valor - p_valor) <= 0.01 * t.total_parcelas + 0.001)
$$;

alter table public.compras_categoria add column if not exists valor_parcela numeric(14, 2);
alter table public.compras_categoria add column if not exists atualizado_em timestamptz not null default now();
-- Até quando as parcelas já receberam a categoria: cada parcela nova herda uma vez só
-- (se depois você voltar uma delas para o automático, a herança não desfaz).
alter table public.compras_categoria add column if not exists herdado_ate timestamptz not null default now();
update public.compras_categoria set atualizado_em = criado_em, herdado_ate = criado_em;
alter table public.compras_categoria drop constraint if exists compras_categoria_user_id_chave_key;
create index if not exists compras_categoria_user_chave_idx on public.compras_categoria (user_id, chave);

-- Converte as chaves guardadas para o formato novo.
with m as (
  select cc.id,
         min(public.chave_compra(t)) as nova,
         mode() within group (order by t.valor) as valor
    from public.compras_categoria cc
    join public.transactions t
      on t.user_id = cc.user_id and t.total_parcelas >= 2 and public.chave_compra_v1(t) = cc.chave
   group by cc.id
)
update public.compras_categoria cc
   set chave = m.nova,
       valor_parcela = case when right(m.nova, 2) = '|p' then m.valor end
  from m
 where m.id = cc.id;

drop function public.chave_compra_v1(public.transactions);

create or replace function public.categorizar_compra(p_transacao text, p_categoria uuid default null, p_pluggy text default null)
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
  v_chave := public.chave_compra(v_ref);
  if v_chave is null then
    raise exception 'Esta transação não é uma compra parcelada.';
  end if;
  v_valor := case when right(v_chave, 2) = '|p' then v_ref.valor end;

  delete from public.compras_categoria cc
   where cc.user_id = (select auth.uid())
     and cc.chave = v_chave
     and (cc.valor_parcela is null or v_valor is null
          or abs(cc.valor_parcela - v_valor) <= 0.01 * v_ref.total_parcelas + 0.001);

  if p_categoria is null and p_pluggy is null then
    return query
      update public.transactions t
         set categoria_propria_id = null, pluggy_categoria_manual_id = null, categoria_manual = false
       where t.user_id = (select auth.uid()) and t.total_parcelas >= 2 and public.mesma_compra(t, v_chave, v_valor)
      returning t.id;
    perform public.aplicar_minhas_regras();
    return;
  end if;

  insert into public.compras_categoria (chave, category_id, pluggy_categoria_id, valor_parcela, atualizado_em, herdado_ate)
  values (v_chave, p_categoria, case when p_categoria is null then p_pluggy end, v_valor, now(), now());

  return query
    update public.transactions t
       set categoria_propria_id = p_categoria,
           pluggy_categoria_manual_id = case when p_categoria is null then p_pluggy end,
           categoria_manual = true
     where t.user_id = (select auth.uid()) and t.total_parcelas >= 2 and public.mesma_compra(t, v_chave, v_valor)
    returning t.id;
end;
$$;
revoke execute on function public.categorizar_compra(text, uuid, text) from public, anon;
grant execute on function public.categorizar_compra(text, uuid, text) to authenticated;

-- ---------- Pós-sincronização (R042 herança só para parcelas novas; R043 "pagto") ----------
create or replace function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
     and t.descricao ~* '(pagamento|pagto|pgto|pag)[^a-z]*(de )?fatura';

  -- 2) Pagamento recebido na conta do cartão.
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and a.tipo = 'CREDIT'
     and t.sentido = 'entrada'
     and t.descricao ilike '%pagamento%';

  -- 2b) Linha "TOTAL DA FATURA" que alguns bancos (ex.: Caixa) lançam no cartão ao fechar a fatura.
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and a.tipo = 'CREDIT'
     and t.sentido = 'saida'
     and t.descricao ~* '^\s*total\s+(da\s+)?fatura';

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
revoke execute on function public.pos_sincronizacao(uuid) from public, anon, authenticated;
grant execute on function public.pos_sincronizacao(uuid) to service_role;

-- ---------- R041: recorrências com trava por usuário ----------
create or replace function public.gerar_recorrencias(p_user uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.recorrencias;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  d date;
  limite date;
  qtd int := 0;
begin
  -- Uma execução por vez para o mesmo usuário (cron das 00:05 e o app abrindo ao mesmo tempo):
  -- a segunda espera e lê o ultima_gerada já atualizado.
  perform pg_advisory_xact_lock(hashtext('recorrencias:' || p_user::text));
  for r in select * from public.recorrencias where user_id = p_user and ativo loop
    d := greatest(coalesce(r.ultima_gerada + 1, r.inicio), hoje - 400);
    limite := least(hoje, coalesce(r.fim, hoje));
    while d <= limite loop
      if public.recorrencia_no_dia(r, d) then
        insert into public.transactions
          (user_id, account_id, data, descricao, valor, sentido, manual,
           categoria_propria_id, categoria_manual, recorrencia_id)
        values
          (r.user_id, r.account_id, (d + r.hora) at time zone 'America/Sao_Paulo', r.descricao, r.valor, r.sentido, true,
           r.categoria_propria_id, r.categoria_propria_id is not null, r.id);
        qtd := qtd + 1;
      end if;
      d := d + 1;
    end loop;
    if limite >= coalesce(r.ultima_gerada, r.inicio - 1) then
      update public.recorrencias set ultima_gerada = limite where id = r.id;
    end if;
  end loop;
  return qtd;
end;
$$;
revoke execute on function public.gerar_recorrencias(uuid) from public, anon, authenticated;
grant execute on function public.gerar_recorrencias(uuid) to service_role;

-- ---------- R044: apagar categoria devolve as transações às regras ----------
create or replace function public.liberar_categoria_apagada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.transactions
     set categoria_manual = false
   where user_id = old.user_id
     and categoria_propria_id = old.id
     and pluggy_categoria_manual_id is null;
  return old;
end;
$$;
drop trigger if exists liberar_categoria_apagada on public.categories;
create trigger liberar_categoria_apagada
  before delete on public.categories
  for each row execute function public.liberar_categoria_apagada();
revoke execute on function public.liberar_categoria_apagada() from public, anon, authenticated;

-- Transações que já ficaram presas assim (categoria apagada antes desta correção).
update public.transactions
   set categoria_manual = false
 where categoria_manual
   and categoria_propria_id is null
   and pluggy_categoria_manual_id is null;

-- ---------- R005/R082: estabelecimento (mesma regra de _shared/estabelecimento.ts) ----------
create or replace function public.eh_intermediador(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p, '') ~* '\y(picpay|mercado\s*pago|mercadopago|pag\s*seguro|pagbank|samsung\s*pay|google\s*pay|apple\s*pay|institui[cç][aã]o\s+de\s+pagamento)\y'
$$;

create or replace function public.loja_na_descricao(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := btrim(coalesce(p, ''));
  loja text;
begin
  if position(' - ' in d) > 0 then
    loja := regexp_replace(d, '^.* - ', '');
  elsif d ~* '^(mp|pag|pg|picpay)\s*\*\s*.+$' then
    loja := regexp_replace(d, '^(mp|pag|pg|picpay)\s*\*\s*', '', 'i');
  end if;
  if loja is null then
    return null;
  end if;
  loja := btrim(regexp_replace(loja, '\s+(bra|br|bras|brasil)$', '', 'i'));
  return case when length(loja) >= 2 then loja end;
end;
$$;

create or replace function public.estabelecimento_real(p_descricao text, p_comerciante text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(p_comerciante, '') is not null and not public.eh_intermediador(p_comerciante) then p_comerciante
    when nullif(p_comerciante, '') is null and not public.eh_intermediador(p_descricao) then null
    else coalesce(public.loja_na_descricao(p_descricao), nullif(p_comerciante, ''))
  end
$$;

-- Recalcula o estabelecimento das transações do banco a partir do que a Pluggy mandou (bruto).
update public.transactions t
   set estabelecimento = x.novo
  from (
    select id,
           public.estabelecimento_real(descricao, coalesce(bruto -> 'merchant' ->> 'name', bruto -> 'merchant' ->> 'businessName')) as novo
      from public.transactions
     where not manual and bruto is not null
  ) x
 where x.id = t.id
   and t.estabelecimento is distinct from x.novo;

-- ---------- R050: regra "contém" ignora espaços repetidos (como diz a dica no app) ----------
create or replace function public.regra_casa(p_modo text, p_padrao text, p_valor text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_valor is not null and case
    when p_modo = 'exato' then
      lower(regexp_replace(trim(p_valor), '\s+', ' ', 'g')) = lower(regexp_replace(trim(p_padrao), '\s+', ' ', 'g'))
    else
      regexp_replace(p_valor, '\s+', ' ', 'g') ilike
        '%' || replace(replace(replace(regexp_replace(trim(p_padrao), '\s+', ' ', 'g'), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  end;
$$;

-- ---------- R019: chave dos cartões com o banco (mesma regra de bancoNaChave em _shared/pluggy.ts) ----------
-- Só o final do cartão (ex.: 1234) pode se repetir em bancos diferentes; com o banco na chave, dois
-- cartões de bancos diferentes nunca são tratados como o mesmo. As próximas sincronizações já gravam assim.
update public.accounts a
   set chave_dedup = a.chave_dedup || '|b:' || x.b
  from (
    select c.id,
           regexp_replace(
             regexp_replace(
               btrim(translate(lower(c.banco), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')),
               '^banco\s+', ''),
             '[^a-z0-9]', '', 'g') as b
      from public.connections c
     where c.banco is not null
  ) x
 where x.id = a.connection_id
   and a.tipo = 'CREDIT'
   and x.b <> ''
   and a.chave_dedup not like 'id|%'
   and a.chave_dedup not like 'manual|%'
   and a.chave_dedup not like '%|b:%';
