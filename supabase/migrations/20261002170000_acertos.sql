-- =====================================================================
-- A receber e a pagar (acertos com outras pessoas)
-- =====================================================================
-- Cada acerto é um valor que alguém te deve (receber) ou que você deve (pagar).
-- Os pagamentos podem ser em partes; cada um pode apontar para a transação do banco
-- que o pagou, para um lançamento manual criado na hora, ou para nada (só registro).

create table public.acertos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('receber', 'pagar')),
  pessoa text not null check (length(trim(pessoa)) > 0),
  descricao text,
  valor numeric(14, 2) not null check (valor > 0),
  data date not null default current_date,
  vencimento date,
  documento text,                          -- CPF/CNPJ da pessoa, só dígitos (ajuda a reconhecer o Pix)
  arquivado boolean not null default false, -- encerrado sem receber tudo (ex.: perdoado)
  criado_em timestamptz not null default now()
);

create table public.acertos_pagamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  acerto_id uuid not null references public.acertos (id) on delete cascade,
  valor numeric(14, 2) not null check (valor > 0),
  data date not null default current_date,
  forma text not null check (forma in ('banco', 'manual', 'registro')),
  transaction_id text references public.transactions (id) on delete set null,
  criado_em timestamptz not null default now()
);

create index acertos_usuario on public.acertos (user_id, arquivado);
create index acertos_pagamentos_acerto on public.acertos_pagamentos (acerto_id);
create index acertos_pagamentos_transacao on public.acertos_pagamentos (transaction_id) where transaction_id is not null;

alter table public.acertos enable row level security;
alter table public.acertos_pagamentos enable row level security;
create policy "dono" on public.acertos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.acertos_pagamentos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.acertos, public.acertos_pagamentos to authenticated;
grant all on public.acertos, public.acertos_pagamentos to service_role;
