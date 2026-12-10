-- M7: cartão manual com fatura (decisão do dono, 07/10). Ex.: alguém recebeu um limite pequeno de um
-- cartão de outra pessoa. Ao criar (ou editar) a conta manual do tipo cartão: dia do fechamento, dia do
-- vencimento e limite. As faturas seguem as mesmas regras dos outros cartões; "Marcar fatura como paga"
-- lança o pagamento no cartão (transferência entre suas contas, não é renda) e devolve o limite.

alter table public.accounts
  add column if not exists dia_fechamento smallint check (dia_fechamento between 1 and 31),
  add column if not exists dia_vencimento smallint check (dia_vencimento between 1 and 31);

-- Dia `p_dia` no mês de `p_mes` (31 em fevereiro vira o último dia).
create or replace function public.dia_no_mes(p_mes date, p_dia int)
returns date
language sql
immutable
set search_path = ''
as $$
  select make_date(extract(year from p_mes)::int, extract(month from p_mes)::int,
                   least(p_dia, extract(day from (date_trunc('month', p_mes) + interval '1 month - 1 day'))::int));
$$;

-- Configura (ou tira) a fatura de um cartão manual. Limite vazio = sem limite.
create or replace function public.configurar_cartao_manual(p_conta text, p_dia_fechamento int, p_dia_vencimento int, p_limite numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (p_dia_fechamento is null) <> (p_dia_vencimento is null)
     or p_dia_fechamento not between 1 and 31 or p_dia_vencimento not between 1 and 31 then
    raise exception 'Informe o dia do fechamento e o dia do vencimento (1 a 31).';
  end if;
  if p_limite is not null and p_limite < 0 then
    raise exception 'Limite inválido.';
  end if;
  update public.accounts
     set dia_fechamento = p_dia_fechamento,
         dia_vencimento = p_dia_vencimento,
         limite_credito = p_limite
   where id = p_conta
     and user_id = (select auth.uid())
     and manual
     and tipo = 'CREDIT';
  if not found then
    raise exception 'Cartão manual não encontrado.';
  end if;
end;
$$;
revoke execute on function public.configurar_cartao_manual(text, int, int, numeric) from public, anon;
grant execute on function public.configurar_cartao_manual(text, int, int, numeric) to authenticated;

-- Paga a fatura do cartão manual: lança uma entrada no cartão marcada como transferência entre contas.
-- Opcional: a saída do banco que pagou (ex.: o Pix) também vira transferência, para não contar o
-- dinheiro duas vezes (uma como gasto no cartão e outra como saída da conta).
create or replace function public.pagar_fatura_manual(p_conta text, p_valor numeric, p_data timestamptz, p_transacao_banco text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id text;
begin
  if p_valor is null or p_valor <= 0 then
    raise exception 'Valor inválido.';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_conta and a.user_id = v_user and a.manual and a.tipo = 'CREDIT') then
    raise exception 'Cartão manual não encontrado.';
  end if;
  insert into public.transactions (user_id, account_id, data, descricao, valor, sentido, manual, movimento_interno_manual)
  values (v_user, p_conta, coalesce(p_data, now()), 'Pagamento da fatura', round(p_valor, 2), 'entrada', true, true)
  returning id into v_id;
  if p_transacao_banco is not null then
    update public.transactions t
       set movimento_interno_manual = true, par_id = v_id
     where t.id = p_transacao_banco and t.user_id = v_user and t.sentido = 'saida';
    if not found then
      raise exception 'Transação do banco não encontrada.';
    end if;
    update public.transactions set par_id = p_transacao_banco where id = v_id;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.pagar_fatura_manual(text, numeric, timestamptz, text) from public, anon;
grant execute on function public.pagar_fatura_manual(text, numeric, timestamptz, text) to authenticated;

-- v_contas: cartão manual com fatura mostra o que está em aberto (compras − pagamentos), o limite livre
-- e as próximas datas de fechamento e vencimento. Colunas novas no fim.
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
  a.dia_fechamento, a.dia_vencimento
from public.accounts a
left join public.connections c on c.id = a.connection_id
where a.duplicada_de is null;
grant select on public.v_contas to authenticated;
