-- Corrige investimentos "sumindo": vários CDBs com o mesmo nome (ex.: os Porquinhos do Inter,
-- que chegam como "CDB - BANCO INTER S.A") viravam um só. Agora só se descarta um investimento
-- quando o mesmo aparece em OUTRA conexão; dentro de uma conexão, todos aparecem.
drop view public.v_investimentos;

create view public.v_investimentos with (security_invoker = true) as
select
  i.id, i.classe, i.tipo, i.subtipo, i.nome, i.codigo, i.emissor, i.instituicao,
  i.saldo, i.valor_bruto, i.valor_aplicado, i.lucro, i.quantidade,
  i.taxa, i.tipo_taxa, i.taxa_fixa_anual, i.rent_mes, i.rent_12m, i.rent_ano,
  i.vencimento, i.data_compra, i.status, i.chave_dedup, i.atualizado_em,
  coalesce(c.apelido, c.banco) as banco
from public.investments i
join public.connections c on c.id = i.connection_id
where coalesce(i.status, 'ACTIVE') <> 'TOTAL_WITHDRAWAL'
  and not exists (
    select 1
      from public.investments j
      join public.connections cj on cj.id = j.connection_id
     where j.user_id = i.user_id
       and j.chave_dedup = i.chave_dedup
       and j.connection_id <> i.connection_id
       and (cj.criado_em, cj.id) < (c.criado_em, c.id)
  );

grant select on public.v_investimentos to authenticated;
