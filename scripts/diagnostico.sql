-- Diagnóstico (só leitura: não muda nada). Rodar uma vez no SQL Editor do Supabase de cada pessoa
-- (supabase.com › projeto › SQL Editor › New query › colar tudo › Run) e mandar o resultado.
-- Não mostra CPF, senhas nem chaves.
with
mig as (
  select '1 migrações (últimas 6)' as secao, version || ' ' || coalesce(name, '') as detalhe, version as ordem
    from supabase_migrations.schema_migrations
   order by version desc
   limit 6
),
con as (
  select '2 conexões' as secao,
         coalesce(c.apelido, '-') || ' | banco: ' || coalesce(c.banco, '(sem banco)') ||
         ' | status: ' || coalesce(c.status, '-') ||
         ' | dados do banco em: ' || coalesce(to_char(c.pluggy_atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), '-') ||
         ' | última sync: ' || coalesce(to_char(c.ultima_sincronizacao at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), '-') ||
         ' | contas: ' || (select count(*) from public.accounts a where a.connection_id = c.id) ||
         case when c.erro is not null then ' | erro: ' || left(c.erro, 120) else '' end as detalhe,
         c.criado_em::text as ordem
    from public.connections c
),
cartoes as (
  -- N03: cartões com o mesmo tipo/agência/final em conexões diferentes.
  select '3 cartões com o mesmo final' as secao,
         'final ' || coalesce(a.numero, '?') || ': ' ||
         coalesce(ca.apelido, ca.banco, '(sem banco)') || case when a.duplicada_de is not null then ' [escondido]' else '' end ||
         ' x ' ||
         coalesce(cb.apelido, cb.banco, '(sem banco)') || case when b.duplicada_de is not null then ' [escondido]' else '' end ||
         case when position('|b:' in a.chave_dedup) = 0 or position('|b:' in b.chave_dedup) = 0 then ' | uma sem banco (o app vai perguntar)'
              when a.chave_dedup = b.chave_dedup then ' | mesmo banco (junta sozinho)'
              else ' | bancos diferentes (nunca junta)' end as detalhe,
         a.numero as ordem
    from public.accounts a
    join public.accounts b
      on b.user_id = a.user_id and b.id > a.id and b.tipo = 'CREDIT'
     and b.connection_id is distinct from a.connection_id
     and regexp_replace(b.chave_dedup, '\|b:[^|]*$', '') = regexp_replace(a.chave_dedup, '\|b:[^|]*$', '')
    left join public.connections ca on ca.id = a.connection_id
    left join public.connections cb on cb.id = b.connection_id
   where a.tipo = 'CREDIT' and a.connection_id is not null and b.connection_id is not null
     and a.chave_dedup not like 'id|%'
),
futuras as (
  -- Pendência 5: transações com data no futuro (ex.: "domingo, 11 out").
  select '4 transações com data futura' as secao,
         to_char(t.data at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || ' | ' ||
         coalesce(left(t.descricao, 40), '-') || ' | R$ ' || t.valor || ' | ' || coalesce(t.status, '-') ||
         ' | conta: ' || coalesce(a.tipo, '-') ||
         case when t.total_parcelas is not null then ' | parcela ' || coalesce(t.parcela_atual::text, '?') || '/' || t.total_parcelas else '' end ||
         ' | bruto.date: ' || coalesce(t.bruto ->> 'date', '-') ||
         ' | createdAt: ' || coalesce(t.bruto ->> 'createdAt', '-') ||
         ' | purchaseDate: ' || coalesce(t.bruto -> 'creditCardMetadata' ->> 'purchaseDate', '-') ||
         ' | billId: ' || coalesce(t.bruto -> 'creditCardMetadata' ->> 'billId', '-') ||
         ' | manual: ' || coalesce(t.manual::text, '-') as detalhe,
         t.data::text as ordem
    from public.transactions t
    left join public.accounts a on a.id = t.account_id
   where t.data > now()
   order by t.data
   limit 30
),
parcelas as (
  select '5 parcelas pendentes (N04)' as secao,
         count(*) || ' parcelas com status PENDING; ' ||
         count(*) filter (where t.categoria_manual) || ' com categoria escolhida à mão' as detalhe,
         '' as ordem
    from public.transactions t
   where t.status = 'PENDING' and t.total_parcelas >= 2
),
syncs as (
  select '6 últimas sincronizações' as secao,
         to_char(s.inicio at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ' | ' || s.origem || ' | ' || s.status ||
         ' | erros: ' || coalesce(left((s.resumo -> 'erros')::text, 300), '[]') ||
         ' | avisos: ' || coalesce(left((s.resumo -> 'avisos')::text, 300), '[]') as detalhe,
         s.inicio::text as ordem
    from public.sync_log s
   order by s.inicio desc
   limit 6
),
faturas as (
  -- "Pago R$ 0,12" na fatura da Caixa: o que o banco mandou como pagamento de cada fatura (últimas 4 de cada cartão).
  select '7 faturas do banco' as secao,
         coalesce(c.apelido, c.banco, '-') || ' final ' || coalesce(a.numero, '?') ||
         ' | vence ' || coalesce(to_char(f.vencimento, 'DD/MM/YYYY'), '-') ||
         ' | fechou ' || coalesce(to_char(f.fechamento, 'DD/MM/YYYY'), '-') ||
         ' | total ' || coalesce(f.total::text, '-') || ' | mínimo ' || coalesce(f.minimo::text, '-') ||
         ' | valor_pago ' || coalesce(f.valor_pago::text, 'null') || ' | pago_em ' || coalesce(f.pago_em::text, '-') ||
         ' | payments: ' || coalesce(left((f.bruto -> 'payments')::text, 400), 'null') as detalhe,
         a.id || f.vencimento::text as ordem
    from (select f.*, row_number() over (partition by f.account_id order by f.vencimento desc) as n from public.faturas f) f
    join public.accounts a on a.id = f.account_id
    left join public.connections c on c.id = a.connection_id
   where f.n <= 4
),
entradas_cartao as (
  -- Pagamentos (entradas) que chegaram nos cartões nos últimos 75 dias.
  select '8 entradas nos cartões (75 dias)' as secao,
         coalesce(c.apelido, c.banco, '-') || ' final ' || coalesce(a.numero, '?') ||
         ' | ' || to_char(t.data at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') ||
         ' | ' || coalesce(left(t.descricao, 40), '-') || ' | R$ ' || t.valor || ' | ' || coalesce(t.status, '-') ||
         ' | interno: ' || coalesce(t.movimento_interno_manual, t.movimento_interno)::text ||
         ' | pluggy_cat: ' || coalesce(t.pluggy_categoria_id, '-') ||
         ' | fatura: ' || coalesce(right(t.fatura_id, 8), '-') as detalhe,
         t.data::text as ordem
    from public.transactions t
    join public.accounts a on a.id = t.account_id and a.tipo = 'CREDIT'
    left join public.connections c on c.id = a.connection_id
   where t.sentido = 'entrada' and t.data > now() - interval '75 days'
   order by t.data desc
   limit 40
),
pagto_conta as (
  -- Pagamentos de fatura saindo das contas (para conferir se o dinheiro saiu e quanto).
  select '9 pagamentos de fatura nas contas (75 dias)' as secao,
         coalesce(c.apelido, c.banco, '-') ||
         ' | ' || to_char(t.data at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') ||
         ' | ' || coalesce(left(t.descricao, 50), '-') || ' | R$ ' || t.valor ||
         ' | interno: ' || coalesce(t.movimento_interno_manual, t.movimento_interno)::text as detalhe,
         t.data::text as ordem
    from public.transactions t
    join public.accounts a on a.id = t.account_id and a.tipo = 'BANK'
    left join public.connections c on c.id = a.connection_id
   where t.sentido = 'saida' and t.data > now() - interval '75 days'
     and (t.descricao ilike any (array['%fatura%', '%cartao%', '%cartão%', '%pagto%', '%pag fat%', '%visa%', '%master%', '%elo %'])
          or t.pluggy_categoria_id = '05100000')
   order by t.data desc
   limit 30
)
select secao, detalhe from (
  select * from mig
  union all select * from con
  union all select * from cartoes
  union all select * from futuras
  union all select * from parcelas
  union all select * from syncs
  union all select * from faturas
  union all select * from entradas_cartao
  union all select * from pagto_conta
) x
order by secao, ordem desc;
