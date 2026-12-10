-- =====================================================================
-- Loja de verdade quando a compra passa por intermediador (PicPay, Mercado Pago...)
-- =====================================================================
-- A Pluggy manda o intermediador como estabelecimento ("PICPAY INSTITUICAO DE PAGAMENTO S/A")
-- e a loja só na descrição ("PicPay Card Débito - Fernandaguimaraes Juiz de Fora Bra").
-- A sincronização já grava a loja nas transações novas; aqui corrigimos as antigas.
-- (Mesma regra de supabase/functions/_shared/estabelecimento.ts.)

with candidatas as (
  select id,
         case
           when descricao like '% - %' then regexp_replace(descricao, '^.* - ', '')
           when descricao ~* '^(mp|pag|pg|picpay)\s*\*\s*.+$' then regexp_replace(descricao, '^(mp|pag|pg|picpay)\s*\*\s*', '', 'i')
         end as loja
    from public.transactions
   where estabelecimento ~* '(picpay|mercado\s*pago|mercadopago|pag\s*seguro|pagbank|samsung\s*pay|google\s*pay|apple\s*pay|institui[cç][aã]o\s+de\s+pagamento)'
),
limpas as (
  select id, btrim(regexp_replace(loja, '\s+(bra|br|bras|brasil)$', '', 'i')) as loja
    from candidatas
   where loja is not null
)
update public.transactions t
   set estabelecimento = l.loja
  from limpas l
 where t.id = l.id
   and length(l.loja) >= 2;
