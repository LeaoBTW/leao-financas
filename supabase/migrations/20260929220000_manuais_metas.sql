-- =====================================================================
-- Lançamentos manuais, contas manuais, metas de economia e regras pelo app
-- =====================================================================

-- ---------- Contas manuais (ex.: Dinheiro, cartão adicional) ----------
alter table public.accounts
  alter column connection_id drop not null,
  alter column id set default ('m_' || gen_random_uuid()::text),
  alter column user_id set default auth.uid(),
  alter column chave_dedup set default ('manual|' || gen_random_uuid()::text),
  add column manual boolean not null default false;

grant insert (nome, tipo, subtipo, manual, apelido) on public.accounts to authenticated;
grant delete on public.accounts to authenticated;

create policy "so_manuais_insert" on public.accounts as restrictive for insert to authenticated
  with check (manual and connection_id is null);
create policy "so_manuais_delete" on public.accounts as restrictive for delete to authenticated
  using (manual);

-- ---------- Lançamentos manuais ----------
alter table public.transactions
  alter column id set default ('m_' || gen_random_uuid()::text),
  alter column user_id set default auth.uid(),
  add column manual boolean not null default false;

grant insert (account_id, data, descricao, valor, sentido, categoria_propria_id, categoria_manual, manual)
  on public.transactions to authenticated;
grant update (descricao, valor, data, sentido, account_id) on public.transactions to authenticated;
grant delete on public.transactions to authenticated;

create policy "so_manuais_insert" on public.transactions as restrictive for insert to authenticated
  with check (
    manual
    and valor > 0
    and exists (
      select 1 from public.accounts a
       where a.id = account_id and a.user_id = (select auth.uid()) and a.manual
    )
  );
create policy "so_manuais_delete" on public.transactions as restrictive for delete to authenticated
  using (manual);

-- Transações vindas do banco: o app só pode mudar categoria e "movimento interno".
create function public.proteger_transacoes_do_banco()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' and not old.manual and (
       new.descricao is distinct from old.descricao
    or new.valor is distinct from old.valor
    or new.data is distinct from old.data
    or new.sentido is distinct from old.sentido
    or new.account_id is distinct from old.account_id
  ) then
    raise exception 'Só lançamentos manuais podem ser editados.';
  end if;
  if current_user = 'authenticated' and new.manual and new.account_id is distinct from old.account_id
     and not exists (select 1 from public.accounts a where a.id = new.account_id and a.manual) then
    raise exception 'Lançamentos manuais só podem ir para contas manuais.';
  end if;
  return new;
end;
$$;

create trigger proteger_transacoes_do_banco
  before update on public.transactions
  for each row execute function public.proteger_transacoes_do_banco();

-- ---------- Metas de economia ----------
create table public.metas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null,
  valor_alvo numeric(14, 2) not null check (valor_alvo > 0),
  data_alvo date,
  account_id text references public.accounts (id) on delete set null,  -- progresso = saldo da conta
  valor_guardado numeric(14, 2) not null default 0,                     -- usado quando não há conta
  criado_em timestamptz not null default now()
);
alter table public.metas enable row level security;
create policy "dono" on public.metas for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.metas to authenticated;
grant all on public.metas to service_role;

-- ---------- Views (contas manuais entram, sem conexão) ----------
drop view public.v_transacoes;
drop view public.v_contas;

create view public.v_contas with (security_invoker = true) as
select
  a.id, a.connection_id, a.tipo, a.subtipo,
  coalesce(a.apelido, a.nome) as nome,
  a.nome as nome_original, a.apelido, a.numero,
  case
    when a.manual and a.tipo = 'BANK' then coalesce((
      select sum(case when t.sentido = 'entrada' then t.valor else -t.valor end)
        from public.transactions t where t.account_id = a.id), 0)
    when a.manual then coalesce((
      select sum(case when t.sentido = 'saida' then t.valor else -t.valor end)
        from public.transactions t
       where t.account_id = a.id
         and t.data >= (date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')), 0)
    else a.saldo
  end as saldo,
  a.limite_credito, a.limite_disponivel, a.fechamento_fatura, a.vencimento_fatura,
  a.oculta, a.manual, a.atualizado_em,
  case when a.manual then coalesce(a.apelido, a.nome) else coalesce(c.apelido, c.banco) end as banco
from public.accounts a
left join public.connections c on c.id = a.connection_id
where a.duplicada_de is null;

create view public.v_transacoes with (security_invoker = true) as
select
  t.id, t.account_id, t.data, t.descricao, t.valor, t.sentido, t.status,
  t.forma_pagamento, t.parcela_atual, t.total_parcelas, t.valor_total_compra,
  t.fatura_id, t.estabelecimento, t.par_id, t.manual,
  t.categoria_propria_id, t.categoria_manual, t.pluggy_categoria_id,
  t.movimento_interno, t.movimento_interno_manual,
  coalesce(t.movimento_interno_manual, t.movimento_interno) as interno,
  a.tipo as conta_tipo, a.subtipo as conta_subtipo,
  coalesce(a.apelido, a.nome) as conta_nome,
  case when a.manual then 'Manual' else coalesce(c.apelido, c.banco) end as banco,
  cp.icone as categoria_icone, cp.cor as categoria_cor,
  coalesce(pc.pai_id, pc.id) as pluggy_grupo_id,
  coalesce(pg.descricao_pt, pg.descricao, pc.descricao_pt, pc.descricao) as pluggy_grupo_nome,
  coalesce(cp.nome, pc.descricao_pt, pc.descricao, 'Sem categoria') as categoria_nome
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = t.pluggy_categoria_id
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;

grant select on public.v_contas, public.v_transacoes to authenticated;

-- ---------- Regras aplicadas na hora, pelo app ----------
create function public.aplicar_minhas_regras()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.transactions t
     set categoria_propria_id = (
           select r.category_id
             from public.category_rules r
            where r.user_id = t.user_id
              and t.descricao ilike '%' || r.texto_contem || '%'
            order by length(r.texto_contem) desc, r.criado_em desc
            limit 1)
   where t.user_id = (select auth.uid())
     and not t.categoria_manual;
end;
$$;
revoke execute on function public.aplicar_minhas_regras() from public, anon;
grant execute on function public.aplicar_minhas_regras() to authenticated;

-- ---------- Pós-sincronização: contas manuais ficam fora dos pares ----------
create or replace function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.marcar_contas_duplicadas(p_user);

  -- Regras de categoria (a regra com o texto mais longo vence).
  update public.transactions t
     set categoria_propria_id = (
           select r.category_id
             from public.category_rules r
            where r.user_id = t.user_id
              and t.descricao ilike '%' || r.texto_contem || '%'
            order by length(r.texto_contem) desc, r.criado_em desc
            limit 1)
   where t.user_id = p_user
     and not t.categoria_manual;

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
     and c.id = t.pluggy_categoria_id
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
