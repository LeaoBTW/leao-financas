-- N04: parcela que troca de id (pendente → confirmada) não "herda de novo" a categoria e as tags da compra.
--
-- A herança (pos_sincronizacao e herdar_tags_compras) vale para parcelas com criado_em depois de
-- herdado_ate. Quando o banco troca o id de uma parcela, a linha nova nascia com criado_em = agora e
-- recebia de novo a categoria/tags da compra, desfazendo o "só esta parcela" (ex.: tag tirada só dela,
-- ou parcela voltada para o automático sem mais nada manual).
--
-- Agora, para toda parcela (total_parcelas >= 2) que some e tem equivalente novo, a nova recebe o
-- criado_em da antiga: para a herança ela já existia. O que já era levado (categoria manual, anotação,
-- tags, comprovantes, acertos) continua sendo levado como antes. Cada linha nova recebe uma antiga só.

create or replace function public.remover_transacoes_ausentes(p_account text, p_desde timestamptz, p_ids text[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd int;
  r record;
  v_alvo text;
  v_manual boolean;
  v_usados text[] := '{}';
begin
  for r in
    select t.*,
           (t.categoria_manual
            or t.pluggy_categoria_manual_id is not null
            or t.movimento_interno_manual is not null
            or t.anotacao is not null
            or exists (select 1 from public.transacao_tags g where g.transaction_id = t.id)
            or exists (select 1 from public.comprovantes c where c.transaction_id = t.id)
            or exists (select 1 from public.acertos_pagamentos p where p.transaction_id = t.id)) as tem_manual
      from public.transactions t
     where t.account_id = p_account
       and t.data >= p_desde + interval '1 day'
       and not (t.id = any (coalesce(p_ids, '{}')))
     order by t.data, t.id
  loop
    v_manual := r.tem_manual;
    continue when not v_manual and coalesce(r.total_parcelas, 0) < 2;

    v_alvo := null;
    select n.id into v_alvo
      from public.transactions n
     where n.account_id = p_account
       and n.id = any (coalesce(p_ids, '{}'))
       and n.id <> r.id
       and not (n.id = any (v_usados))
       and n.valor = r.valor
       and n.sentido = r.sentido
       and abs(extract(epoch from (n.data - r.data))) <= 4 * 86400
       -- Parcela só casa com parcela da mesma compra (mesmo número de parcelas e, se os dois têm, mesma parcela).
       and (coalesce(r.total_parcelas, 0) < 2
            or ((n.total_parcelas is null or n.total_parcelas = r.total_parcelas)
                and (n.parcela_atual is null or r.parcela_atual is null or n.parcela_atual = r.parcela_atual)))
       -- Para levar o que foi feito à mão, a nova não pode ter nada manual (não sobrescreve).
       and (not v_manual
            or (not n.categoria_manual
                and n.pluggy_categoria_manual_id is null
                and n.movimento_interno_manual is null
                and n.anotacao is null
                and not exists (select 1 from public.transacao_tags g where g.transaction_id = n.id)
                and not exists (select 1 from public.comprovantes c where c.transaction_id = n.id)
                and not exists (select 1 from public.acertos_pagamentos p where p.transaction_id = n.id)))
     order by (n.criado_em > now() - interval '1 hour') desc,
              (n.parcela_atual is not distinct from r.parcela_atual) desc,
              (lower(coalesce(n.descricao, '')) = lower(coalesce(r.descricao, ''))) desc,
              abs(extract(epoch from (n.data - r.data)))
     limit 1;

    if v_alvo is not null then
      v_usados := v_usados || v_alvo;
      if v_manual then
        update public.transactions
           set categoria_propria_id = r.categoria_propria_id,
               pluggy_categoria_manual_id = r.pluggy_categoria_manual_id,
               categoria_manual = r.categoria_manual,
               movimento_interno_manual = r.movimento_interno_manual,
               anotacao = r.anotacao
         where id = v_alvo;
        insert into public.transacao_tags (transaction_id, tag_id, user_id)
        select v_alvo, g.tag_id, g.user_id from public.transacao_tags g where g.transaction_id = r.id
        on conflict do nothing;
        update public.comprovantes set transaction_id = v_alvo where transaction_id = r.id;
        update public.acertos_pagamentos set transaction_id = v_alvo where transaction_id = r.id;
      end if;
      if coalesce(r.total_parcelas, 0) >= 2 then
        update public.transactions
           set criado_em = least(criado_em, r.criado_em)
         where id = v_alvo;
      end if;
    end if;
  end loop;

  delete from public.transactions
  where account_id = p_account
    and data >= p_desde + interval '1 day'
    and not (id = any (coalesce(p_ids, '{}')));
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;
revoke execute on function public.remover_transacoes_ausentes(text, timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.remover_transacoes_ausentes(text, timestamptz, text[]) to service_role;
