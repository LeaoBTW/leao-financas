-- "permission denied for table transactions" ao salvar um lançamento manual (conta do dono, 26/10).
-- Desde 16/10 o lançamento manual aceita categoria da Pluggy e o app manda pluggy_categoria_manual_id
-- no insert (mesmo nulo, a coluna vai junto). A coluna só tinha permissão de update
-- (20261001220000_corrigir_categoria_pluggy.sql); o insert do app só podia usar as colunas da
-- 20260929220000_manuais_metas.sql e a anotacao. O Postgres recusa a linha inteira.
-- O RLS (so_manuais_insert) continua garantindo que o app só cria lançamento manual.

grant insert (pluggy_categoria_manual_id) on public.transactions to authenticated;
