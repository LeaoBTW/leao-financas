-- =====================================================================
-- Faturas do cartão de crédito (vindas da Pluggy)
-- =====================================================================
-- Cada fatura fechada traz fechamento, vencimento, total, mínimo e pagamentos.
-- As compras apontam para a fatura pelo campo transactions.fatura_id.
-- A fatura ainda aberta não vem aqui: o app soma as compras sem fatura.

create table public.faturas (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id text not null references public.accounts (id) on delete cascade,
  vencimento date,
  fechamento date,
  total numeric(14, 2),
  minimo numeric(14, 2),
  parcelavel boolean,
  valor_pago numeric(14, 2),
  pago_em date,
  encargos jsonb,
  bruto jsonb,
  atualizado_em timestamptz not null default now()
);

create index faturas_conta on public.faturas (account_id, vencimento desc);

alter table public.faturas enable row level security;
create policy "dono" on public.faturas for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.faturas to authenticated;
grant all on public.faturas to service_role;
