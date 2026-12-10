-- =====================================================================
-- Faturas e compras parceladas
-- =====================================================================
-- 1) Linha "TOTAL DA FATURA" do cartão (ex.: Caixa) passa a ser movimento interno: não é gasto.
-- 2) Categoria escolhida para uma compra parcelada vale para todas as parcelas dela,
--    inclusive as que ainda vão chegar, sem afetar outras compras na mesma loja.

-- Identifica a compra parcelada: cartão + descrição sem o número da parcela + nº de parcelas + total em reais.
-- (A 1ª parcela às vezes difere 1 centavo; por isso o total é arredondado para reais inteiros.)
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
         round(coalesce(t.valor_total_compra, t.valor * t.total_parcelas))::bigint
  end
$$;

create table public.compras_categoria (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null,
  category_id uuid references public.categories (id) on delete cascade,
  pluggy_categoria_id text references public.pluggy_categories (id),
  criado_em timestamptz not null default now(),
  unique (user_id, chave),
  check ((category_id is null) <> (pluggy_categoria_id is null))
);
alter table public.compras_categoria enable row level security;
create policy "dono" on public.compras_categoria for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.compras_categoria to authenticated;
grant all on public.compras_categoria to service_role;

-- Muda a categoria de todas as parcelas da compra (as que já vieram e as próximas).
-- Sem categoria (as duas nulas): volta a compra inteira para o automático.
-- Devolve os ids das parcelas alteradas.
create or replace function public.categorizar_compra(p_transacao text, p_categoria uuid default null, p_pluggy text default null)
returns setof text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_chave text;
begin
  select public.chave_compra(t) into v_chave
    from public.transactions t
   where t.id = p_transacao and t.user_id = (select auth.uid());
  if v_chave is null then
    raise exception 'Esta transação não é uma compra parcelada.';
  end if;

  if p_categoria is null and p_pluggy is null then
    delete from public.compras_categoria where user_id = (select auth.uid()) and chave = v_chave;
    return query
      update public.transactions t
         set categoria_propria_id = null, pluggy_categoria_manual_id = null, categoria_manual = false
       where t.user_id = (select auth.uid()) and t.total_parcelas >= 2 and public.chave_compra(t) = v_chave
      returning t.id;
    perform public.aplicar_minhas_regras();
    return;
  end if;

  insert into public.compras_categoria (chave, category_id, pluggy_categoria_id)
  values (v_chave, p_categoria, case when p_categoria is null then p_pluggy end)
  on conflict (user_id, chave) do update
     set category_id = excluded.category_id, pluggy_categoria_id = excluded.pluggy_categoria_id;

  return query
    update public.transactions t
       set categoria_propria_id = p_categoria,
           pluggy_categoria_manual_id = case when p_categoria is null then p_pluggy end,
           categoria_manual = true
     where t.user_id = (select auth.uid()) and t.total_parcelas >= 2 and public.chave_compra(t) = v_chave
    returning t.id;
end;
$$;
revoke execute on function public.categorizar_compra(text, uuid, text) from public, anon;
grant execute on function public.categorizar_compra(text, uuid, text) to authenticated;

-- Pós-sincronização: igual à anterior + as parcelas novas herdam a categoria da compra
-- e a linha "TOTAL DA FATURA" vira movimento interno.
create or replace function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.marcar_contas_duplicadas(p_user);

  -- Compras parceladas com categoria escolhida para a compra inteira: as parcelas novas herdam.
  update public.transactions t
     set categoria_propria_id = cc.category_id,
         pluggy_categoria_manual_id = cc.pluggy_categoria_id,
         categoria_manual = true
    from public.compras_categoria cc
   where t.user_id = p_user
     and cc.user_id = p_user
     and not t.categoria_manual
     and t.total_parcelas >= 2
     and public.chave_compra(t) = cc.chave;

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

  -- 2b) Linha "TOTAL DA FATURA" que alguns bancos (ex.: Caixa) lançam no cartão ao fechar a fatura:
  --     não é compra, é o resumo da fatura. Fica fora dos gastos (senão o mês conta a fatura duas vezes).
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
