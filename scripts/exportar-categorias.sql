-- Exporta as categorias que a pessoa criou, como estão organizadas, as regras, as tags e exemplos de gastos
-- de cada categoria (só leitura, sem CPF/CNPJ). Serve para o Claude conferir se alguma categoria deveria
-- ser tag e por que uma categoria não aparece em Ajustes › Categorias e regras.
-- Rodar no SQL Editor do Supabase e exportar o CSV (o resultado é uma célula só, com tudo em JSON).
select json_build_object(
  'gerado_em', now(),
  'categorias', (
    select coalesce(json_agg(json_build_object(
      'id', c.id, 'nome', c.nome, 'cor', c.cor, 'criado_em', c.criado_em,
      'qtd_gastos', (select count(*) from public.transactions t where t.categoria_propria_id = c.id),
      'total', (select sum(abs(t.valor)) from public.transactions t where t.categoria_propria_id = c.id),
      'exemplos', (
        select coalesce(json_agg(json_build_object('data', x.data::date, 'descricao', x.descricao, 'valor', x.valor, 'manual', x.categoria_manual)), '[]'::json)
          from (select t.data, t.descricao, t.valor, t.categoria_manual from public.transactions t
                 where t.categoria_propria_id = c.id order by t.data desc limit 15) x
      )
    ) order by c.nome), '[]'::json)
      from public.categories c
  ),
  'arranjo', (
    select coalesce(json_agg(json_build_object('item', a.item, 'pai', a.pai, 'ordem', a.ordem, 'oculta', a.oculta) order by a.pai nulls first, a.ordem), '[]'::json)
      from public.categoria_arranjo a
  ),
  -- Todas as categorias da Pluggy guardadas no projeto, com quantos gastos usam cada uma.
  'pluggy', (
    select coalesce(json_agg(json_build_object(
      'id', p.id, 'descricao', p.descricao, 'descricao_pt', p.descricao_pt, 'pai_id', p.pai_id, 'pai_descricao', p.pai_descricao,
      'qtd', (select count(*) from public.transactions t where coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id) = p.id)
    ) order by p.id), '[]'::json)
      from public.pluggy_categories p
  ),
  -- Categorias da Pluggy usadas nas transações que não estão na tabela acima.
  'pluggy_faltando', (
    select coalesce(json_agg(json_build_object('id', x.id, 'qtd', x.qtd)), '[]'::json)
      from (select coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id) as id, count(*) as qtd
              from public.transactions t
             where coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id) is not null
               and not exists (select 1 from public.pluggy_categories p where p.id = coalesce(t.pluggy_categoria_manual_id, t.pluggy_categoria_id))
             group by 1) x
  ),
  'pluggy_sem_grupo', (
    select coalesce(json_agg(json_build_object('id', p.id, 'descricao', p.descricao, 'pai_id', p.pai_id)), '[]'::json)
      from public.pluggy_categories p
     where p.pai_id is not null and not exists (select 1 from public.pluggy_categories g where g.id = p.pai_id)
  ),
  'regras', (
    select coalesce(json_agg(json_build_object(
      'texto', case when r.campo = 'documento' then '(documento)' else r.texto_contem end,
      'campo', r.campo, 'modo', r.modo, 'sentido', r.sentido,
      'categoria_id', r.category_id, 'pluggy_categoria_id', r.pluggy_categoria_id
    )), '[]'::json)
      from public.category_rules r
  ),
  'tags', (
    select coalesce(json_agg(json_build_object(
      'nome', g.nome,
      'qtd', (select count(*) from public.transacao_tags tt where tt.tag_id = g.id)
    ) order by g.nome), '[]'::json)
      from public.tags g
  )
)::text as dados;
