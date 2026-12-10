-- =====================================================================
-- Gastos fixos: o que você paga todo mês (aluguel, assinaturas, contas da casa)
-- =====================================================================
-- Cada gasto fixo junta as transações cuja descrição "limpa" (sem Pix, números,
-- cidade etc., calculada no app) está em "chaves". Assim os próximos meses entram
-- sozinhos, sem precisar marcar transação por transação.
--
-- status:
--   'fixo'     = você confirmou que é gasto fixo
--   'ignorado' = você disse que não é (não volta para a revisão)

create table public.gastos_fixos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  chaves text[] not null default '{}',
  status text not null default 'fixo' check (status in ('fixo', 'ignorado')),
  valor_previsto numeric(14, 2) check (valor_previsto is null or valor_previsto > 0),  -- vazio = média dos meses
  dia_previsto smallint check (dia_previsto between 1 and 31),                         -- vazio = dia mais comum
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index gastos_fixos_usuario on public.gastos_fixos (user_id);
create index gastos_fixos_chaves on public.gastos_fixos using gin (chaves);

alter table public.gastos_fixos enable row level security;
create policy "dono" on public.gastos_fixos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.gastos_fixos to authenticated;
grant all on public.gastos_fixos to service_role;

-- Cada descrição pertence a um só gasto fixo: ao gravar, a chave sai dos outros.
-- Quem fica sem chave é apagado, a não ser um fixo com valor previsto
-- (ex.: diarista paga em dinheiro, que não tem transação no banco).
create or replace function public.gastos_fixos_chaves_unicas()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.chaves := coalesce(array(select distinct x from unnest(new.chaves) x where length(trim(x)) > 0 order by x), '{}');
  new.atualizado_em := now();

  if pg_trigger_depth() > 1 or cardinality(new.chaves) = 0 then
    return new;
  end if;

  update public.gastos_fixos g
     set chaves = array(select x from unnest(g.chaves) x where not (x = any (new.chaves)))
   where g.user_id = new.user_id
     and g.id <> new.id
     and g.chaves && new.chaves;

  delete from public.gastos_fixos g
   where g.user_id = new.user_id
     and g.id <> new.id
     and cardinality(g.chaves) = 0
     and (g.status = 'ignorado' or g.valor_previsto is null);

  return new;
end;
$$;

create trigger chaves_unicas
  before insert or update on public.gastos_fixos
  for each row execute function public.gastos_fixos_chaves_unicas();
