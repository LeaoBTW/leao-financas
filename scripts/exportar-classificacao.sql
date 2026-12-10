-- Etapa 1 da "natureza" das transações (só leitura): exporta contas, cartões e lançamentos dos últimos
-- 12 meses para o Claude comparar, no PC, a regra de hoje (movimento entre contas) com a regra nova.
-- Sem CPF/CNPJ: só diz se o outro lado da transação é o próprio titular de alguma conta sua.
-- Rodar no SQL Editor do Supabase de cada pessoa e exportar o CSV (uma célula só, em JSON).
select json_build_object(
  'gerado_em', now(),
  'contas', (
    select coalesce(json_agg(json_build_object(
      'id', a.id, 'tipo', a.tipo, 'subtipo', a.subtipo, 'nome', coalesce(a.apelido, a.nome), 'manual', a.manual,
      'banco', coalesce(c.apelido, c.banco), 'duplicada', a.duplicada_de is not null, 'oculta', a.oculta
    )), '[]'::json)
      from public.accounts a
      left join public.connections c on c.id = a.connection_id
  ),
  'categorias_pluggy', (
    select coalesce(json_agg(json_build_object('id', pc.id, 'descricao', pc.descricao, 'pai', pc.pai_descricao)), '[]'::json)
      from public.pluggy_categories pc
     where pc.id in (select distinct coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id) from public.transactions t)
  ),
  'transacoes', (
    select coalesce(json_agg(json_build_object(
      'id', t.id, 'account_id', t.account_id, 'data', t.data, 'descricao', t.descricao, 'valor', t.valor,
      'sentido', t.sentido, 'status', t.status, 'forma', t.forma_pagamento, 'manual', t.manual,
      'cat', coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id),
      'mi', t.movimento_interno, 'mi_manual', t.movimento_interno_manual, 'par', t.par_id is not null,
      'parcela', t.parcela_atual, 'parcelas', t.total_parcelas, 'fatura', t.fatura_id is not null,
      'titular', exists (
        select 1 from public.accounts d
         where d.user_id = t.user_id and d.titular_documento is not null
           and d.titular_documento = case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end),
      'outro_lado_doc', (case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end) is not null,
      'tipo_op', t.bruto ->> 'operationType',
      'metodo', t.bruto #>> '{paymentData,paymentMethod}'
    ) order by t.data), '[]'::json)
      from public.transactions t
      join public.accounts a on a.id = t.account_id
     where a.duplicada_de is null and t.data > now() - interval '12 months'
  )
)::text as dados;
