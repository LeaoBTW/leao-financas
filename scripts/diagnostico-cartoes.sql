-- Diagnóstico dos cartões (só leitura). Rodar no SQL Editor do Supabase da pessoa e mandar o resultado (CSV).
-- Compara o que o banco mandou (saldo, datas, faturas) com as compras de cada período.
with
contas as (
  select '1 cartão' as secao,
         coalesce(c.apelido, c.banco, '-') || ' · ' || coalesce(a.nome, '-') || ' · final ' || coalesce(right(a.numero, 4), '?') ||
         ' | saldo (banco) ' || coalesce(a.saldo::text, '-') ||
         ' | limite ' || coalesce(a.limite_credito::text, '-') || ' livre ' || coalesce(a.limite_disponivel::text, '-') ||
         ' | fecha ' || coalesce(a.fechamento_fatura::text, '-') || ' vence ' || coalesce(a.vencimento_fatura::text, '-') ||
         ' | atualizado ' || to_char(a.atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as detalhe,
         a.id as ordem
    from public.accounts a
    left join public.connections c on c.id = a.connection_id
   where a.tipo = 'CREDIT' and a.duplicada_de is null and not a.manual
),
faturas as (
  select '2 últimas faturas do banco' as secao,
         coalesce(right(a.numero, 4), '?') || ' | vence ' || coalesce(f.vencimento::text, '-') || ' fechou ' || coalesce(f.fechamento::text, '-') ||
         ' | total ' || coalesce(f.total::text, '-') || ' | pago ' || coalesce(f.valor_pago::text, '-') ||
         ' | id ' || right(f.id, 6) as detalhe,
         a.id || f.vencimento::text as ordem
    from (select f.*, row_number() over (partition by f.account_id order by f.vencimento desc) n from public.faturas f) f
    join public.accounts a on a.id = f.account_id
   where f.n <= 2
),
periodo as (
  -- Lançamentos de cada cartão desde 45 dias atrás, separados por: sem fatura do banco ou com fatura,
  -- pendente/confirmada, data já passou ou ainda vai chegar, parcelada ou não.
  select '3 lançamentos por tipo' as secao,
         coalesce(right(a.numero, 4), '?') ||
         ' | ' || to_char(date_trunc('day', t.data at time zone 'America/Sao_Paulo'), 'YYYY-MM') ||
         ' | fatura ' || coalesce(right(t.fatura_id, 6), 'sem') ||
         ' | ' || coalesce(t.status, '-') ||
         ' | ' || case when t.data > now() then 'futura' else 'já passou' end ||
         ' | ' || case when coalesce(t.total_parcelas, 0) >= 2 then 'parcelada' else 'à vista' end ||
         ' | ' || t.sentido ||
         ' | ' || case when upper(coalesce(t.descricao, '')) like 'TOTAL%FATURA%' then 'TOTAL DA FATURA' when coalesce(t.movimento_interno_manual, t.movimento_interno) then 'interno' else '' end ||
         ' | qtd ' || count(*) || ' | soma ' || sum(t.valor) as detalhe,
         a.id || min(t.data)::text as ordem
    from public.transactions t
    join public.accounts a on a.id = t.account_id
   where a.tipo = 'CREDIT' and not a.manual and t.data >= now() - interval '45 days' and t.data < now() + interval '40 days'
   group by a.id, a.numero, to_char(date_trunc('day', t.data at time zone 'America/Sao_Paulo'), 'YYYY-MM'), t.fatura_id, t.status,
            t.data > now(), coalesce(t.total_parcelas, 0) >= 2, t.sentido,
            case when upper(coalesce(t.descricao, '')) like 'TOTAL%FATURA%' then 'TOTAL DA FATURA' when coalesce(t.movimento_interno_manual, t.movimento_interno) then 'interno' else '' end
),
totais as (
  select '4 linhas TOTAL DA FATURA' as secao,
         coalesce(right(a.numero, 4), '?') || ' | ' || to_char(t.data at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') ||
         ' | "' || t.descricao || '" | ' || t.valor || ' | ' || t.sentido || ' | fatura ' || coalesce(right(t.fatura_id, 6), 'sem') as detalhe,
         t.data::text as ordem
    from public.transactions t
    join public.accounts a on a.id = t.account_id
   where a.tipo = 'CREDIT' and upper(coalesce(t.descricao, '')) like '%TOTAL%' and t.data > now() - interval '120 days'
)
select secao, detalhe from (
  select * from contas union all select * from faturas union all select * from periodo union all select * from totais
) x
order by secao, ordem;
