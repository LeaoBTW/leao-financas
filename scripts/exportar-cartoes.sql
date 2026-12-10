-- Exporta os dados dos cartões (só leitura) para o Claude rodar no PC o mesmo cálculo de faturas do app
-- e comparar com o app do banco. Sem CPF/CNPJ. Rodar no SQL Editor do Supabase e exportar o CSV
-- (o resultado é uma célula só, com tudo em JSON).
select json_build_object(
  'gerado_em', now(),
  'contas', (
    select coalesce(json_agg(json_build_object(
      'id', a.id, 'tipo', a.tipo, 'nome', coalesce(a.apelido, a.nome), 'numero', right(a.numero, 4), 'manual', a.manual,
      'saldo', a.saldo, 'limite_credito', a.limite_credito, 'limite_disponivel', a.limite_disponivel,
      'fechamento_fatura', a.fechamento_fatura, 'vencimento_fatura', a.vencimento_fatura,
      'banco', coalesce(c.apelido, c.banco), 'atualizado_em', a.atualizado_em
    )), '[]'::json)
      from public.accounts a
      left join public.connections c on c.id = a.connection_id
     where a.tipo = 'CREDIT' and a.duplicada_de is null
  ),
  'faturas', (
    select coalesce(json_agg(json_build_object(
      'id', f.id, 'account_id', f.account_id, 'vencimento', f.vencimento, 'fechamento', f.fechamento,
      'total', f.total, 'minimo', f.minimo, 'valor_pago', f.valor_pago, 'pago_em', f.pago_em
    )), '[]'::json)
      from public.faturas f
      join public.accounts a on a.id = f.account_id
     where a.tipo = 'CREDIT' and f.vencimento > now() - interval '200 days'
  ),
  'ultimas_syncs', (
    select coalesce(json_agg(json_build_object('inicio', s.inicio, 'status', s.status, 'erros', s.resumo -> 'erros') order by s.inicio desc), '[]'::json)
      from (select * from public.sync_log order by inicio desc limit 5) s
  ),
  'transacoes', (
    select coalesce(json_agg(json_build_object(
      'id', t.id, 'account_id', t.account_id, 'data', t.data, 'descricao', t.descricao, 'valor', t.valor,
      'sentido', t.sentido, 'status', t.status, 'conta_tipo', a.tipo, 'manual', t.manual,
      'interno', coalesce(t.movimento_interno_manual, t.movimento_interno),
      'parcela_atual', t.parcela_atual, 'total_parcelas', t.total_parcelas, 'valor_total_compra', t.valor_total_compra,
      'fatura_id', t.fatura_id,
      'pluggy_categoria_id', coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id),
      'mi', t.movimento_interno, 'mi_manual', t.movimento_interno_manual,
      'criado_em', t.criado_em, 'atualizado_em', t.atualizado_em,
      'data_compra', case when t.bruto #>> '{creditCardMetadata,purchaseDate}' ~ '^\d{4}-\d{2}-\d{2}'
                          then left(t.bruto #>> '{creditCardMetadata,purchaseDate}', 10) end
    ) order by t.data), '[]'::json)
      from public.transactions t
      join public.accounts a on a.id = t.account_id
     where a.tipo = 'CREDIT' and a.duplicada_de is null and t.data > now() - interval '200 days'
  )
)::text as dados;
