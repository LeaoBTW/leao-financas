-- =====================================================================
-- Investimentos (com histórico mensal) e lançamentos recorrentes
-- =====================================================================

-- ---------- Investimentos vindos da Pluggy ----------
create table public.investments (
  id text primary key,                                -- id da Pluggy
  user_id uuid not null references auth.users (id) on delete cascade,
  connection_id uuid not null references public.connections (id) on delete cascade,
  classe text not null check (classe in ('renda_fixa', 'renda_variavel')),
  tipo text not null,                                 -- FIXED_INCOME, EQUITY, MUTUAL_FUND...
  subtipo text,                                       -- CDB, LCI, STOCK...
  nome text,
  codigo text,
  emissor text,
  instituicao text,
  saldo numeric(16, 2) not null default 0,            -- valor líquido atual
  valor_bruto numeric(16, 2),
  valor_aplicado numeric(16, 2),
  lucro numeric(16, 2),
  quantidade numeric(20, 8),
  taxa numeric(10, 4),
  tipo_taxa text,                                     -- CDI, IPCA, SELIC...
  taxa_fixa_anual numeric(10, 4),
  rent_mes numeric(10, 4),
  rent_12m numeric(10, 4),
  rent_ano numeric(10, 4),
  vencimento date,
  data_compra date,
  status text,
  chave_dedup text not null,
  atualizado_em timestamptz not null default now(),
  bruto jsonb
);
create index investments_user_idx on public.investments (user_id, chave_dedup);

-- Um registro por mês de cada investimento e de cada poupança: o último saldo visto no mês.
-- A Pluggy só informa o saldo atual; o histórico é montado a partir daqui, mês a mês.
create table public.historico_saldos (
  user_id uuid not null references auth.users (id) on delete cascade,
  chave text not null,                                -- inv|<chave_dedup> ou conta|<chave_dedup>
  mes date not null,                                  -- dia 1 do mês (horário de Brasília)
  classe text not null check (classe in ('renda_fixa', 'renda_variavel', 'poupanca')),
  nome text,
  saldo numeric(16, 2) not null,
  connection_id uuid references public.connections (id) on delete cascade,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave, mes)
);

alter table public.investments enable row level security;
alter table public.historico_saldos enable row level security;
create policy "dono" on public.investments for select to authenticated using (user_id = (select auth.uid()));
create policy "dono" on public.historico_saldos for select to authenticated using (user_id = (select auth.uid()));
grant select on public.investments, public.historico_saldos to authenticated;
grant all on public.investments, public.historico_saldos to service_role;

-- Sem duplicatas (o mesmo investimento pode vir por duas conexões) e sem os resgatados.
create view public.v_investimentos with (security_invoker = true) as
select distinct on (i.user_id, i.chave_dedup)
  i.id, i.classe, i.tipo, i.subtipo, i.nome, i.codigo, i.emissor, i.instituicao,
  i.saldo, i.valor_bruto, i.valor_aplicado, i.lucro, i.quantidade,
  i.taxa, i.tipo_taxa, i.taxa_fixa_anual, i.rent_mes, i.rent_12m, i.rent_ano,
  i.vencimento, i.data_compra, i.status, i.chave_dedup, i.atualizado_em,
  coalesce(c.apelido, c.banco) as banco
from public.investments i
join public.connections c on c.id = i.connection_id
where coalesce(i.status, 'ACTIVE') <> 'TOTAL_WITHDRAWAL'
order by i.user_id, i.chave_dedup, i.atualizado_em desc;
grant select on public.v_investimentos to authenticated;

-- ---------- Lançamentos recorrentes ----------
create table public.recorrencias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id text not null references public.accounts (id) on delete cascade,
  descricao text,
  valor numeric(14, 2) not null check (valor > 0),
  sentido text not null check (sentido in ('entrada', 'saida')),
  categoria_propria_id uuid references public.categories (id) on delete set null,
  frequencia text not null check (frequencia in ('diaria', 'dias_uteis', 'semanal', 'dias_semana', 'mensal_dia', 'mensal_semana')),
  dias_semana int[],                                  -- 0 = domingo ... 6 = sábado (dias_semana)
  dia_mes int check (dia_mes between 1 and 31),       -- mensal_dia
  semana_mes int check (semana_mes between 1 and 5),  -- mensal_semana (5 = última)
  dia_semana int check (dia_semana between 0 and 6),  -- mensal_semana
  hora time not null default '12:00',
  inicio date not null,
  fim date,
  ativo boolean not null default true,
  ultima_gerada date,
  criado_em timestamptz not null default now(),
  check (frequencia <> 'dias_semana' or cardinality(dias_semana) > 0),
  check (frequencia <> 'mensal_dia' or dia_mes is not null),
  check (frequencia <> 'mensal_semana' or (semana_mes is not null and dia_semana is not null)),
  check (fim is null or fim >= inicio)
);
alter table public.recorrencias enable row level security;
create policy "dono" on public.recorrencias for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "so_contas_manuais" on public.recorrencias as restrictive for all to authenticated
  using (true)
  with check (exists (select 1 from public.accounts a where a.id = account_id and a.manual and a.user_id = (select auth.uid())));
grant select, insert, update, delete on public.recorrencias to authenticated;
grant all on public.recorrencias to service_role;

alter table public.transactions
  add column recorrencia_id uuid references public.recorrencias (id) on delete set null;

-- A recorrência cai neste dia?
create function public.recorrencia_no_dia(r public.recorrencias, d date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select d >= r.inicio
     and (r.fim is null or d <= r.fim)
     and case r.frequencia
           when 'diaria' then true
           when 'dias_uteis' then extract(isodow from d) between 1 and 5
           when 'semanal' then extract(dow from d) = extract(dow from r.inicio)
           when 'dias_semana' then extract(dow from d)::int = any (r.dias_semana)
           when 'mensal_dia' then extract(day from d)::int = least(
             r.dia_mes, extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int)
           when 'mensal_semana' then extract(dow from d)::int = r.dia_semana and (
             case when r.semana_mes = 5
                  then (d + 7) > (date_trunc('month', d) + interval '1 month')::date
                  else (extract(day from d)::int - 1) / 7 + 1 = r.semana_mes end)
           else false
         end;
$$;

-- Cria os lançamentos devidos até hoje (no máximo 400 dias para trás).
create function public.gerar_recorrencias(p_user uuid)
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

create function public.gerar_minhas_recorrencias()
returns int
language sql
security definer
set search_path = ''
as $$ select public.gerar_recorrencias((select auth.uid())); $$;

create function public.gerar_recorrencias_todos()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare u uuid;
begin
  for u in select distinct user_id from public.recorrencias where ativo loop
    perform public.gerar_recorrencias(u);
  end loop;
end;
$$;

-- Próximas ocorrências (a partir de amanhã) para mostrar no app.
create function public.proximas_recorrencias(p_dias int default 7)
returns table (recorrencia_id uuid, dia date, descricao text, valor numeric, sentido text)
language sql
stable
set search_path = ''
as $$
  select r.id, g.d::date, r.descricao, r.valor, r.sentido
    from public.recorrencias r
    cross join generate_series(
      (now() at time zone 'America/Sao_Paulo')::date + 1,
      (now() at time zone 'America/Sao_Paulo')::date + least(greatest(p_dias, 1), 60),
      interval '1 day') as g(d)
   where r.ativo and r.user_id = (select auth.uid()) and public.recorrencia_no_dia(r, g.d::date)
   order by 2, 3;
$$;

revoke execute on function public.gerar_recorrencias(uuid) from public, anon, authenticated;
revoke execute on function public.gerar_recorrencias_todos() from public, anon, authenticated;
revoke execute on function public.gerar_minhas_recorrencias() from public, anon;
revoke execute on function public.proximas_recorrencias(int) from public, anon;
grant execute on function public.gerar_minhas_recorrencias() to authenticated;
grant execute on function public.proximas_recorrencias(int) to authenticated;
grant execute on function public.gerar_recorrencias(uuid) to service_role;

-- Todo dia às 00:05 de Brasília.
select cron.schedule('recorrencias-diarias', '5 3 * * *', 'select public.gerar_recorrencias_todos()');

-- ---------- View de transações com o vínculo da recorrência ----------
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
  coalesce(cp.nome, pc.descricao_pt, pc.descricao, 'Sem categoria') as categoria_nome
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = t.pluggy_categoria_id
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;
grant select on public.v_transacoes to authenticated;

-- ---------- v_contas com a chave usada no histórico da poupança ----------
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
  a.oculta, a.manual, a.atualizado_em, a.chave_dedup,
  case when a.manual then coalesce(a.apelido, a.nome) else coalesce(c.apelido, c.banco) end as banco
from public.accounts a
left join public.connections c on c.id = a.connection_id
where a.duplicada_de is null;
grant select on public.v_contas to authenticated;
