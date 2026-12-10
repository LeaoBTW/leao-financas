-- =====================================================================
-- Regras de categoria pelo outro lado da transação
-- =====================================================================
-- Critérios:
--   documento: CPF/CNPJ do outro lado é exatamente este
--   nome:      nome do outro lado contém / é exatamente
--   descricao: descrição contém / é exatamente
-- "Outro lado" = quem recebeu, quando você pagou; quem pagou, quando você recebeu.
-- Cada regra pode valer só para saídas, só para entradas ou para as duas
-- (ex.: Pix da sua mãe para você = "Mesada"; seu Pix para ela = "Família").
-- Quando mais de uma regra serve: documento > nome > descrição; "exato" > "contém";
-- depois o texto mais longo e a regra mais nova.

alter table public.category_rules
  add column campo text not null default 'descricao' check (campo in ('descricao', 'nome', 'documento')),
  add column modo text not null default 'contem' check (modo in ('contem', 'exato')),
  add column sentido text not null default 'ambos' check (sentido in ('ambos', 'saida', 'entrada'));

-- Compara ignorando maiúsculas e espaços repetidos. "contém" trata % e _ como texto comum.
create or replace function public.regra_casa(p_modo text, p_padrao text, p_valor text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_valor is not null and case
    when p_modo = 'exato' then
      lower(regexp_replace(trim(p_valor), '\s+', ' ', 'g')) = lower(regexp_replace(trim(p_padrao), '\s+', ' ', 'g'))
    else
      p_valor ilike '%' || replace(replace(replace(trim(p_padrao), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  end;
$$;

-- Dados do outro lado de uma transação.
create or replace function public.outro_lado_documento(t public.transactions)
returns text
language sql
stable
set search_path = ''
as $$
  select case when t.sentido = 'saida' then t.recebedor_documento else t.pagador_documento end;
$$;

create or replace function public.outro_lado_nome(t public.transactions)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(trim(case when t.sentido = 'saida'
                          then t.bruto #>> '{paymentData,receiver,name}'
                          else t.bruto #>> '{paymentData,payer,name}' end), '');
$$;

create or replace function public.regra_serve_campos(p_campo text, p_modo text, p_texto text, p_sentido text, t public.transactions)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (coalesce(p_sentido, 'ambos') = 'ambos' or p_sentido = t.sentido) and case p_campo
    when 'documento' then public.outro_lado_documento(t) = regexp_replace(p_texto, '\D', '', 'g')
    when 'nome' then public.regra_casa(p_modo, p_texto, public.outro_lado_nome(t))
    else public.regra_casa(p_modo, p_texto, t.descricao)
  end;
$$;

create or replace function public.regra_serve(r public.category_rules, t public.transactions)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.regra_serve_campos(r.campo, r.modo, r.texto_contem, r.sentido, t);
$$;

create or replace function public.aplicar_regras(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with escolha as (
    select t.id,
           (select r
              from public.category_rules r
             where r.user_id = t.user_id
               and public.regra_serve(r, t)
             order by case r.campo when 'documento' then 0 when 'nome' then 1 else 2 end,
                      case r.modo when 'exato' then 0 else 1 end,
                      length(r.texto_contem) desc,
                      r.criado_em desc
             limit 1) as r
      from public.transactions t
     where t.user_id = p_user
       and not t.categoria_manual
  )
  update public.transactions t
     set categoria_propria_id = (e.r).category_id,
         pluggy_categoria_manual_id = (e.r).pluggy_categoria_id
    from escolha e
   where e.id = t.id
     and (t.categoria_propria_id is distinct from (e.r).category_id
          or t.pluggy_categoria_manual_id is distinct from (e.r).pluggy_categoria_id);
end;
$$;

-- Prévia para o app: quantas transações uma regra pegaria (e quantas não mudam
-- porque você escolheu a categoria à mão).
create or replace function public.previa_regra(p_campo text, p_modo text, p_texto text, p_sentido text default 'ambos')
returns table (total int, manuais int)
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::int, count(*) filter (where t.categoria_manual)::int
    from public.transactions t
   where t.user_id = (select auth.uid())
     and length(trim(coalesce(p_texto, ''))) > 0
     and public.regra_serve_campos(p_campo, p_modo, p_texto, p_sentido, t);
$$;

revoke execute on function public.previa_regra(text, text, text, text) from public, anon;
grant execute on function public.previa_regra(text, text, text, text) to authenticated;
revoke execute on function public.aplicar_regras(uuid) from public, anon, authenticated;
grant execute on function public.aplicar_regras(uuid) to service_role;
