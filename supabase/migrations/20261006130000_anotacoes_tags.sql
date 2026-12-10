-- =====================================================================
-- Anotação e tags nas transações
-- =====================================================================
-- Anotação: texto livre em qualquer transação (inclusive as que vêm do banco).
-- Tags: várias por transação, em gastos e entradas, criadas pelo usuário (nome + cor).
-- Compra parcelada: a tag pode valer para todas as parcelas, inclusive as que ainda vão chegar.

-- ---------- Anotação ----------
alter table public.transactions add column if not exists anotacao text check (anotacao is null or length(anotacao) <= 500);
grant insert (anotacao), update (anotacao) on public.transactions to authenticated;

-- ---------- Tags ----------
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 40),
  cor text,
  criado_em timestamptz not null default now()
);
create unique index tags_user_nome_idx on public.tags (user_id, lower(btrim(nome)));
alter table public.tags enable row level security;
create policy "dono" on public.tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.tags to authenticated;
grant all on public.tags to service_role;

create table public.transacao_tags (
  transaction_id text not null references public.transactions (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (transaction_id, tag_id)
);
create index transacao_tags_tag_idx on public.transacao_tags (tag_id);
create index transacao_tags_user_idx on public.transacao_tags (user_id);
alter table public.transacao_tags enable row level security;
create policy "dono" on public.transacao_tags for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.transactions t where t.id = transaction_id and t.user_id = (select auth.uid()))
    and exists (select 1 from public.tags g where g.id = tag_id and g.user_id = (select auth.uid()))
  );
grant select, insert, delete on public.transacao_tags to authenticated;
grant all on public.transacao_tags to service_role;

-- Tag escolhida para uma compra parcelada inteira: as parcelas novas recebem a tag uma vez
-- (se você tirar a tag de uma parcela depois, ela não volta).
create table public.compras_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null,
  valor_parcela numeric(14, 2),
  tag_id uuid not null references public.tags (id) on delete cascade,
  atualizado_em timestamptz not null default now(),
  herdado_ate timestamptz not null default now()
);
create index compras_tags_user_idx on public.compras_tags (user_id, chave);
alter table public.compras_tags enable row level security;
create policy "dono" on public.compras_tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.compras_tags to authenticated;
grant all on public.compras_tags to service_role;

-- Põe (p_marcar = true) ou tira a tag de todas as parcelas da compra. Devolve os ids alterados.
create or replace function public.marcar_tag_compra(p_transacao text, p_tag uuid, p_marcar boolean)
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

  delete from public.compras_tags ct
   where ct.user_id = (select auth.uid())
     and ct.tag_id = p_tag
     and ct.chave = v_chave
     and (ct.valor_parcela is null or v_valor is null
          or abs(ct.valor_parcela - v_valor) <= 0.01 * v_ref.total_parcelas + 0.001);

  if p_marcar then
    insert into public.compras_tags (chave, valor_parcela, tag_id) values (v_chave, v_valor, p_tag);
    return query
      insert into public.transacao_tags (transaction_id, tag_id)
      select t.id, p_tag
        from public.transactions t
       where t.user_id = (select auth.uid()) and t.total_parcelas >= 2 and public.mesma_compra(t, v_chave, v_valor)
      on conflict do nothing
      returning transaction_id;
  else
    return query
      delete from public.transacao_tags tt
       using public.transactions t
       where tt.transaction_id = t.id
         and tt.tag_id = p_tag
         and t.user_id = (select auth.uid()) and t.total_parcelas >= 2 and public.mesma_compra(t, v_chave, v_valor)
      returning tt.transaction_id;
  end if;
end;
$$;
revoke execute on function public.marcar_tag_compra(text, uuid, boolean) from public, anon;
grant execute on function public.marcar_tag_compra(text, uuid, boolean) to authenticated;

-- Chamado pela sincronização depois do pós-processamento: parcelas novas recebem as tags da compra.
create or replace function public.herdar_tags_compras(p_user uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd int;
begin
  insert into public.transacao_tags (transaction_id, tag_id, user_id)
  select t.id, ct.tag_id, p_user
    from public.compras_tags ct
    join public.transactions t
      on t.user_id = p_user
     and t.total_parcelas >= 2
     and t.criado_em > ct.herdado_ate
     and public.mesma_compra(t, ct.chave, ct.valor_parcela)
   where ct.user_id = p_user
  on conflict do nothing;
  get diagnostics v_qtd = row_count;
  update public.compras_tags set herdado_ate = now() where user_id = p_user;
  return v_qtd;
end;
$$;
revoke execute on function public.herdar_tags_compras(uuid) from public, anon, authenticated;
grant execute on function public.herdar_tags_compras(uuid) to service_role;

-- Ao mudar a chave da compra (troca de conta principal, R002), as tags da compra acompanham.
create or replace function public.mover_chaves_tags(p_user uuid, p_de text, p_para text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.compras_tags
     set chave = p_para || substr(chave, length(p_de) + 1)
   where user_id = p_user and chave like p_de || '|%';
$$;
revoke execute on function public.mover_chaves_tags(uuid, text, text) from public, anon, authenticated;

-- ---------- Limpeza (R017) também leva anotação e tags ----------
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
  for r in
    select t.*
      from public.transactions t
     where t.account_id = p_account
       and t.data >= p_desde + interval '1 day'
       and not (t.id = any (coalesce(p_ids, '{}')))
       and (t.categoria_manual
            or t.pluggy_categoria_manual_id is not null
            or t.movimento_interno_manual is not null
            or t.anotacao is not null
            or exists (select 1 from public.transacao_tags g where g.transaction_id = t.id)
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
       and n.anotacao is null
       and not exists (select 1 from public.transacao_tags g where g.transaction_id = n.id)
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
             movimento_interno_manual = r.movimento_interno_manual,
             anotacao = r.anotacao
       where id = v_alvo;
      insert into public.transacao_tags (transaction_id, tag_id, user_id)
      select v_alvo, g.tag_id, g.user_id from public.transacao_tags g where g.transaction_id = r.id
      on conflict do nothing;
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

-- Troca de conta principal (R002): as chaves das tags de compra acompanham as de categoria.
create or replace function public.marcar_contas_duplicadas(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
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
     order by (nullif(principal, id) is null) desc
  loop
    if r.depois is null then
      update public.accounts set duplicada_de = null, buscar_completo = true where id = r.id;
    else
      if r.antes is null then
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
        perform public.mover_chaves_tags(p_user, r.id, r.depois);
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

-- ---------- v_transacoes com anotação e tags ----------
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
  nullif(trim(t.bruto #>> '{creditCardMetadata,cardNumber}'), '') as cartao_final,

  -- Feitos por você
  t.anotacao,
  coalesce((select array_agg(g.tag_id order by g.criado_em) from public.transacao_tags g where g.transaction_id = t.id), '{}') as tags
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id)
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;
