-- N03: o app pergunta se dois cartões são o mesmo, em vez de decidir sozinho.
--
-- Cartões de conexões diferentes com o mesmo tipo, agência e final, quando pelo menos uma das conexões
-- não tem o banco (caso do Meu Pluggy), não são mais juntados automaticamente. O Início pergunta
-- "São o mesmo cartão?":
--   Sim  = junta como as duplicadas de sempre (principal = a da conexão viva; histórico, metas e apelido vão junto);
--   Não  = nunca junta.
-- Até a resposta, ficam separados. Os pares que já estavam juntados continuam juntos até a resposta.
-- Com os dois bancos conhecidos nada muda: mesmo banco junta sozinho, banco diferente nunca junta (R019).

create table public.contas_mesmo_cartao (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conta_a text not null references public.accounts (id) on delete cascade,
  conta_b text not null references public.accounts (id) on delete cascade,
  mesma boolean not null,
  -- false = par que já estava juntado antes desta migração: continua junto, mas a pergunta aparece.
  respondido boolean not null default true,
  criado_em timestamptz not null default now(),
  primary key (conta_a, conta_b),
  check (conta_a < conta_b)
);
create index contas_mesmo_cartao_user_idx on public.contas_mesmo_cartao (user_id);
create index contas_mesmo_cartao_b_idx on public.contas_mesmo_cartao (conta_b);
alter table public.contas_mesmo_cartao enable row level security;
create policy "dono" on public.contas_mesmo_cartao for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.contas_mesmo_cartao to authenticated;
grant all on public.contas_mesmo_cartao to service_role;

-- Cartão cuja conexão não tem o banco: a chave não leva o "|b:" (ver chaveDedup em _shared/pluggy.ts).
create or replace function public.cartao_sem_banco(a public.accounts)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select a.tipo = 'CREDIT'
     and not a.manual
     and a.connection_id is not null
     and a.chave_dedup not like 'id|%'
     and a.chave_dedup not like 'manual|%'
     and a.chave_dedup not like '%|b:%';
$$;

-- Chave sem o banco: tipo|agência|final.
create or replace function public.chave_sem_banco(p_chave text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(p_chave, '\|b:[^|]*$', '');
$$;

-- Pares que já estavam juntados: continuam juntos e entram na lista de perguntas.
insert into public.contas_mesmo_cartao (user_id, conta_a, conta_b, mesma, respondido)
select a.user_id, least(a.id, p.id), greatest(a.id, p.id), true, false
  from public.accounts a
  join public.accounts p on p.id = a.duplicada_de
 where a.tipo = 'CREDIT'
   and p.tipo = 'CREDIT'
   and a.connection_id is distinct from p.connection_id
   and (public.cartao_sem_banco(a) or public.cartao_sem_banco(p))
on conflict do nothing;

-- ---------- Duplicadas: cartão sem banco só junta com resposta "Sim" ----------
create or replace function public.marcar_contas_duplicadas(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    with contas as (
      select a.id, a.chave_dedup, a.duplicada_de, a.criado_em, a.atualizado_em,
             public.cartao_sem_banco(a) as sem_banco,
             c.banco as banco_conexao, c.pluggy_atualizado_em
        from public.accounts a
        left join public.connections c on c.id = a.connection_id
       where a.user_id = p_user
    ),
    pares as (
      select m.conta_a as x, m.conta_b as y from public.contas_mesmo_cartao m where m.user_id = p_user and m.mesma
      union all
      select m.conta_b, m.conta_a from public.contas_mesmo_cartao m where m.user_id = p_user and m.mesma
    ),
    base as (
      -- Grupo: contas no mesmo grupo são a mesma conta. Cartão sem banco fica sozinho, a não ser que
      -- você tenha dito que é o mesmo de outro: aí entra no grupo do cartão com banco (e usa esse banco),
      -- ou, se o outro também não tem banco, num grupo dos dois.
      select k.id, k.duplicada_de, k.criado_em,
             case
               when not k.sem_banco then k.chave_dedup
               else coalesce(pb.chave_dedup, 'q|' || least(k.id, coalesce(ps.menor, k.id)))
             end as grupo,
             -- "Viva": a conexão entregou dados nos últimos 7 dias E esta conta veio junto (V03).
             coalesce(k.pluggy_atualizado_em > now() - interval '7 days', false)
               and k.atualizado_em > now() - interval '7 days' as viva,
             lower(btrim(coalesce(case when k.sem_banco and pb.id is not null then pb.banco_conexao else k.banco_conexao end, ''))) as banco
        from contas k
        left join lateral (
          select y.id, y.chave_dedup, y.banco_conexao
            from pares p join contas y on y.id = p.y
           where p.x = k.id and not y.sem_banco
           order by y.id
           limit 1
        ) pb on k.sem_banco
        left join lateral (
          select min(p.y) as menor
            from pares p join contas y on y.id = p.y
           where p.x = k.id and y.sem_banco
        ) ps on k.sem_banco
    ),
    com_atual as (
      -- Banco da principal de hoje: só troca de principal entre contas do mesmo banco (V04).
      select b.*,
             first_value(banco) over (partition by grupo order by (duplicada_de is null) desc, criado_em, id) as banco_atual
        from base b
    ),
    ranqueadas as (
      select id, duplicada_de,
             first_value(id) over (partition by grupo
                                   order by (viva and banco = banco_atual) desc, (duplicada_de is null) desc, criado_em, id) as principal
        from com_atual
    )
    select id, duplicada_de as antes, nullif(principal, id) as depois
      from ranqueadas
     where duplicada_de is distinct from nullif(principal, id)
     order by (nullif(principal, id) is null) desc
  loop
    if r.depois is null then
      -- Volta a ser conta própria (ex.: resposta "Não, são diferentes"): as transações que ela tinha
      -- passado para a outra voltam (o id da conta na Pluggy fica guardado em bruto) e o histórico é buscado de novo.
      update public.transactions
         set account_id = r.id
       where account_id = r.antes
         and bruto ->> 'accountId' = r.id;
      update public.accounts set duplicada_de = null, buscar_completo = true where id = r.id;
    else
      if r.antes is null then
        update public.transactions set account_id = r.depois where account_id = r.id;
        update public.metas set account_id = r.depois where account_id = r.id;
        -- Faturas mais antigas que as que a nova conexão tem: vão junto (V05).
        update public.faturas f
           set account_id = r.depois
         where f.account_id = r.id
           and f.vencimento < coalesce((select min(n.vencimento) from public.faturas n where n.account_id = r.depois), 'infinity'::date);
        update public.compras_categoria
           set chave = r.depois || substr(chave, length(r.id) + 1)
         where user_id = p_user and chave like r.id || '|%';
        perform public.mover_chaves_tags(p_user, r.id, r.depois);
        update public.accounts n
           set apelido = coalesce(n.apelido, o.apelido),
               oculta = n.oculta or o.oculta,
               buscar_completo = true
          from public.accounts o
         where n.id = r.depois and o.id = r.id;
      end if;
      update public.accounts set duplicada_de = r.depois where id = r.id;
    end if;
  end loop;

  delete from public.transactions t
   using public.accounts a
   where a.id = t.account_id
     and a.user_id = p_user
     and a.duplicada_de is not null;
end;
$$;
revoke execute on function public.marcar_contas_duplicadas(uuid) from public, anon, authenticated;
grant execute on function public.marcar_contas_duplicadas(uuid) to service_role;

-- ---------- Para o app: pares para perguntar (Início) e respondidos (Ajustes › Contas) ----------
create or replace function public.pares_mesmo_cartao()
returns table (
  conta_a text, conta_b text, final text,
  nome_a text, nome_b text, conexao_a text, conexao_b text,
  situacao text  -- pendente | mesma | diferentes
)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, b.id, coalesce(a.numero, b.numero),
         coalesce(a.apelido, a.nome, 'Cartão'), coalesce(b.apelido, b.nome, 'Cartão'),
         coalesce(ca.apelido, ca.banco, 'conexão sem banco'), coalesce(cb.apelido, cb.banco, 'conexão sem banco'),
         case when m.conta_a is null or not m.respondido then 'pendente'
              when m.mesma then 'mesma'
              else 'diferentes' end
    from public.accounts a
    join public.accounts b
      on b.user_id = a.user_id
     and b.id > a.id
     and b.tipo = 'CREDIT'
     and b.connection_id is distinct from a.connection_id
     and public.chave_sem_banco(b.chave_dedup) = public.chave_sem_banco(a.chave_dedup)
    left join public.connections ca on ca.id = a.connection_id
    left join public.connections cb on cb.id = b.connection_id
    left join public.contas_mesmo_cartao m on m.conta_a = a.id and m.conta_b = b.id
   where a.user_id = (select auth.uid())
     and a.tipo = 'CREDIT'
     and a.connection_id is not null
     and b.connection_id is not null
     and not a.manual and not b.manual
     and a.chave_dedup not like 'id|%'
     and (public.cartao_sem_banco(a) or public.cartao_sem_banco(b))
     -- Sem resposta, só pergunta entre contas que aparecem (uma já juntada a outra não entra de novo).
     and (m.conta_a is not null or (a.duplicada_de is null and b.duplicada_de is null))
   order by 1, 2;
$$;
revoke execute on function public.pares_mesmo_cartao() from public, anon;
grant execute on function public.pares_mesmo_cartao() to authenticated;

create or replace function public.responder_mesmo_cartao(p_conta_a text, p_conta_b text, p_mesma boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null or p_mesma is null or p_conta_a = p_conta_b
     or (select count(*) from public.accounts a
          where a.id in (p_conta_a, p_conta_b) and a.user_id = v_user and a.tipo = 'CREDIT' and not a.manual) <> 2 then
    raise exception 'Cartões não encontrados.';
  end if;
  insert into public.contas_mesmo_cartao (user_id, conta_a, conta_b, mesma, respondido)
  values (v_user, least(p_conta_a, p_conta_b), greatest(p_conta_a, p_conta_b), p_mesma, true)
  on conflict (conta_a, conta_b) do update set mesma = excluded.mesma, respondido = true, criado_em = now();
  perform public.marcar_contas_duplicadas(v_user);
end;
$$;
revoke execute on function public.responder_mesmo_cartao(text, text, boolean) from public, anon;
grant execute on function public.responder_mesmo_cartao(text, text, boolean) to authenticated;

-- "Desfazer resposta": a pergunta volta (e, até responder de novo, os dois ficam separados).
create or replace function public.desfazer_mesmo_cartao(p_conta_a text, p_conta_b text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'Sessão expirada.';
  end if;
  delete from public.contas_mesmo_cartao
   where user_id = v_user
     and conta_a = least(p_conta_a, p_conta_b)
     and conta_b = greatest(p_conta_a, p_conta_b);
  perform public.marcar_contas_duplicadas(v_user);
end;
$$;
revoke execute on function public.desfazer_mesmo_cartao(text, text) from public, anon;
grant execute on function public.desfazer_mesmo_cartao(text, text) to authenticated;
