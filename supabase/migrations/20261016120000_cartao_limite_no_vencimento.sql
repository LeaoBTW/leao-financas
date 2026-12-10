-- Cartão manual: interruptor "o vencimento libera o limite" (pedido do dono, 16/10). Desligado por
-- padrão (o limite só volta com "Marcar fatura como paga", como antes). Ligado: no dia do vencimento,
-- o limite livre passa a contar só a fatura aberta. Não lança pagamento nem muda as faturas.

alter table public.accounts
  add column if not exists limite_volta_no_vencimento boolean not null default false;
-- O app liga e desliga direto (só vale para cartão manual com dias de fatura e limite).
grant update (limite_volta_no_vencimento) on public.accounts to authenticated;

-- Fechamento da fatura que venceu por último (vencimento hoje conta como vencido), no fuso de São Paulo.
-- Fechamento no mesmo mês do vencimento se o dia vier antes; senão, no mês anterior (como no app).
create or replace function public.fechamento_do_ultimo_vencimento(p_dia_fechamento int, p_dia_vencimento int)
returns date
language sql
stable
set search_path = ''
as $$
  with h as (
    select x.hoje, x.hoje - (extract(day from x.hoje)::int - 1) as inicio_mes
      from (select (now() at time zone 'America/Sao_Paulo')::date as hoje) x
  ),
  v as (
    select case when public.dia_no_mes(hoje, p_dia_vencimento) <= hoje
                then inicio_mes
                else (inicio_mes - interval '1 month')::date end as mes_venc
      from h
  )
  select case when p_dia_fechamento < p_dia_vencimento
              then public.dia_no_mes(mes_venc, p_dia_fechamento)
              else public.dia_no_mes((mes_venc - interval '1 month')::date, p_dia_fechamento) end
    from v;
$$;
revoke execute on function public.fechamento_do_ultimo_vencimento(int, int) from public, anon;
grant execute on function public.fechamento_do_ultimo_vencimento(int, int) to authenticated;

-- v_contas igual à de 20261007130000, com o interruptor no limite livre e a coluna nova no fim.
create or replace view public.v_contas with (security_invoker = true) as
select
  a.id, a.connection_id, a.tipo, a.subtipo,
  coalesce(a.apelido, a.nome) as nome,
  a.nome as nome_original, a.apelido, a.numero,
  case
    when a.manual and a.tipo = 'BANK' then coalesce((
      select sum(case when t.sentido = 'entrada' then t.valor else -t.valor end)
        from public.transactions t where t.account_id = a.id), 0)
    when a.manual and a.dia_fechamento is not null then coalesce((
      select sum(case when t.sentido = 'saida' then t.valor else -t.valor end)
        from public.transactions t where t.account_id = a.id), 0)
    when a.manual then coalesce((
      select sum(case when t.sentido = 'saida' then t.valor else -t.valor end)
        from public.transactions t
       where t.account_id = a.id
         and t.data >= (date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')), 0)
    else a.saldo
  end as saldo,
  a.limite_credito,
  case
    -- Interruptor ligado: no dia do vencimento a fatura que venceu sai do limite (como se tivesse sido
    -- paga). Conta só o que é da fatura aberta: compras desde o fechamento da que venceu por último
    -- (compra no dia do fechamento já é da seguinte), sem os "Pagamento da fatura" lançados no cartão.
    when a.manual and a.tipo = 'CREDIT' and a.limite_credito is not null and a.limite_volta_no_vencimento
         and a.dia_fechamento is not null and a.dia_vencimento is not null then (a.limite_credito - coalesce((
      select sum(case when t.sentido = 'saida' then t.valor else -t.valor end)
        from public.transactions t
       where t.account_id = a.id
         and not (t.sentido = 'entrada' and t.movimento_interno_manual)
         and (t.data at time zone 'America/Sao_Paulo')::date >= public.fechamento_do_ultimo_vencimento(a.dia_fechamento, a.dia_vencimento)), 0))::numeric(14, 2)
    when a.manual and a.tipo = 'CREDIT' and a.limite_credito is not null then (a.limite_credito - coalesce((
      select sum(case when t.sentido = 'saida' then t.valor else -t.valor end)
        from public.transactions t where t.account_id = a.id), 0))::numeric(14, 2)
    else a.limite_disponivel
  end as limite_disponivel,
  case
    when a.manual and a.dia_fechamento is not null then (
      select case when public.dia_no_mes(h, a.dia_fechamento) >= h then public.dia_no_mes(h, a.dia_fechamento)
                  else public.dia_no_mes((h + interval '1 month')::date, a.dia_fechamento) end
        from (select (now() at time zone 'America/Sao_Paulo')::date as h) x)
    else a.fechamento_fatura
  end as fechamento_fatura,
  case
    when a.manual and a.dia_vencimento is not null then (
      select case when public.dia_no_mes(h, a.dia_vencimento) >= h then public.dia_no_mes(h, a.dia_vencimento)
                  else public.dia_no_mes((h + interval '1 month')::date, a.dia_vencimento) end
        from (select (now() at time zone 'America/Sao_Paulo')::date as h) x)
    else a.vencimento_fatura
  end as vencimento_fatura,
  a.oculta, a.manual, a.atualizado_em, a.chave_dedup,
  case when a.manual then coalesce(a.apelido, a.nome) else coalesce(c.apelido, c.banco) end as banco,
  a.dia_fechamento, a.dia_vencimento, a.limite_volta_no_vencimento
from public.accounts a
left join public.connections c on c.id = a.connection_id
where a.duplicada_de is null;
grant select on public.v_contas to authenticated;
