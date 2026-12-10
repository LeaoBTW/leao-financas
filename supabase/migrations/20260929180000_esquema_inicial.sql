-- =====================================================================
-- App de finanças pessoais: esquema inicial
-- Um projeto Supabase por pessoa, com um único usuário por projeto.
-- =====================================================================

-- ---------- Extensões ----------
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
create extension if not exists pg_net with schema extensions;

-- ---------- Tabelas ----------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text,
  configuracao_concluida boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Client ID fica aqui; o Client Secret fica criptografado no Vault
-- e só é lido pelas Edge Functions.
create table public.pluggy_credentials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  client_id text not null,
  secret_id uuid not null,
  atualizado_em timestamptz not null default now()
);

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null,
  banco text,
  apelido text,
  status text,
  erro text,
  pluggy_atualizado_em timestamptz,
  ultima_sincronizacao timestamptz,
  criado_em timestamptz not null default now(),
  unique (user_id, item_id)
);

create table public.accounts (
  id text primary key,                               -- id da conta na Pluggy
  user_id uuid not null references auth.users (id) on delete cascade,
  connection_id uuid not null references public.connections (id) on delete cascade,
  tipo text not null,                                -- BANK | CREDIT
  subtipo text,                                      -- CHECKING_ACCOUNT | SAVINGS_ACCOUNT | CREDIT_CARD
  nome text,
  numero text,
  agencia_conta text,                                -- bankData.transferNumber
  titular_documento text,                            -- CPF do titular, só dígitos
  saldo numeric(14, 2),
  limite_credito numeric(14, 2),
  limite_disponivel numeric(14, 2),
  fechamento_fatura date,
  vencimento_fatura date,
  chave_dedup text not null,                         -- mesma conta vinda por duas conexões
  duplicada_de text references public.accounts (id) on delete set null,
  apelido text,
  oculta boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index accounts_user_dedup_idx on public.accounts (user_id, chave_dedup);

-- Categorias da Pluggy (globais, preenchidas pela sincronização)
create table public.pluggy_categories (
  id text primary key,
  descricao text,
  descricao_pt text,
  pai_id text,
  pai_descricao text
);

-- Categorias criadas pelo usuário
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null,
  icone text,
  cor text,
  criado_em timestamptz not null default now(),
  unique (user_id, nome)
);

create table public.transactions (
  id text primary key,                               -- id da transação na Pluggy
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id text not null references public.accounts (id) on delete cascade,
  data timestamptz not null,
  descricao text,
  valor numeric(14, 2) not null,                     -- sempre positivo
  sentido text not null check (sentido in ('entrada', 'saida')),
  status text,                                       -- POSTED | PENDING
  forma_pagamento text,                              -- cartao_credito | pix | transferencia | boleto | debito | saque | tarifa | outro
  pluggy_categoria_id text,
  categoria_propria_id uuid references public.categories (id) on delete set null,
  categoria_manual boolean not null default false,   -- true = escolhida à mão, regras não mexem
  parcela_atual int,
  total_parcelas int,
  valor_total_compra numeric(14, 2),
  fatura_id text,
  estabelecimento text,
  pagador_documento text,
  recebedor_documento text,
  movimento_interno boolean not null default false,  -- detectado automaticamente
  movimento_interno_manual boolean,                  -- null = segue o automático
  par_id text references public.transactions (id) on delete set null,
  bruto jsonb,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index transactions_user_data_idx on public.transactions (user_id, data desc);
create index transactions_account_data_idx on public.transactions (account_id, data);

create table public.category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  texto_contem text not null check (length(trim(texto_contem)) > 0),
  category_id uuid not null references public.categories (id) on delete cascade,
  criado_em timestamptz not null default now()
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria_propria_id uuid references public.categories (id) on delete cascade,
  pluggy_categoria_id text,
  valor_limite numeric(14, 2) not null check (valor_limite > 0),
  criado_em timestamptz not null default now(),
  check (num_nonnulls(categoria_propria_id, pluggy_categoria_id) = 1)
);

create table public.sync_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  origem text not null,                              -- app | cron
  status text not null,                              -- rodando | ok | parcial | erro
  inicio timestamptz not null default now(),
  fim timestamptz,
  resumo jsonb
);
create index sync_log_user_inicio_idx on public.sync_log (user_id, inicio desc);

-- ---------- Views para o app (respeitam o RLS de quem consulta) ----------

create view public.v_contas with (security_invoker = true) as
select
  a.id, a.connection_id, a.tipo, a.subtipo,
  coalesce(a.apelido, a.nome) as nome,
  a.nome as nome_original, a.apelido, a.numero, a.saldo,
  a.limite_credito, a.limite_disponivel, a.fechamento_fatura, a.vencimento_fatura,
  a.oculta, a.atualizado_em,
  coalesce(c.apelido, c.banco) as banco
from public.accounts a
join public.connections c on c.id = a.connection_id
where a.duplicada_de is null;

create view public.v_transacoes with (security_invoker = true) as
select
  t.id, t.account_id, t.data, t.descricao, t.valor, t.sentido, t.status,
  t.forma_pagamento, t.parcela_atual, t.total_parcelas, t.valor_total_compra,
  t.fatura_id, t.estabelecimento, t.par_id,
  t.categoria_propria_id, t.categoria_manual, t.pluggy_categoria_id,
  t.movimento_interno, t.movimento_interno_manual,
  coalesce(t.movimento_interno_manual, t.movimento_interno) as interno,
  a.tipo as conta_tipo, a.subtipo as conta_subtipo,
  coalesce(a.apelido, a.nome) as conta_nome,
  coalesce(c.apelido, c.banco) as banco,
  cp.icone as categoria_icone, cp.cor as categoria_cor,
  coalesce(pc.pai_id, pc.id) as pluggy_grupo_id,
  coalesce(pg.descricao_pt, pg.descricao, pc.descricao_pt, pc.descricao) as pluggy_grupo_nome,
  coalesce(cp.nome, pc.descricao_pt, pc.descricao, 'Sem categoria') as categoria_nome
from public.transactions t
join public.accounts a on a.id = t.account_id
join public.connections c on c.id = a.connection_id
left join public.categories cp on cp.id = t.categoria_propria_id
left join public.pluggy_categories pc on pc.id = t.pluggy_categoria_id
left join public.pluggy_categories pg on pg.id = pc.pai_id
where a.duplicada_de is null and not a.oculta;

-- ---------- Row Level Security ----------

alter table public.profiles enable row level security;
alter table public.pluggy_credentials enable row level security;
alter table public.connections enable row level security;
alter table public.accounts enable row level security;
alter table public.pluggy_categories enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.category_rules enable row level security;
alter table public.budgets enable row level security;
alter table public.sync_log enable row level security;

create policy "dono" on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.pluggy_credentials for select to authenticated
  using (user_id = (select auth.uid()));
create policy "dono" on public.connections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "leitura" on public.pluggy_categories for select to authenticated
  using (true);
create policy "dono" on public.categories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.transactions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.category_rules for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.budgets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono" on public.sync_log for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------- Permissões da Data API (tabelas não são expostas automaticamente) ----------

revoke all on all tables in schema public from anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select on public.pluggy_credentials to authenticated;
grant select, delete on public.connections to authenticated;
grant update (apelido) on public.connections to authenticated;
grant select on public.accounts to authenticated;
grant update (apelido, oculta) on public.accounts to authenticated;
grant select on public.pluggy_categories to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select on public.transactions to authenticated;
grant update (categoria_propria_id, categoria_manual, movimento_interno_manual) on public.transactions to authenticated;
grant select, insert, update, delete on public.category_rules to authenticated;
grant select, insert, update, delete on public.budgets to authenticated;
grant select on public.sync_log to authenticated;
grant select on public.v_contas, public.v_transacoes to authenticated;

grant all on all tables in schema public to service_role;

-- ---------- Um único usuário por projeto + perfil automático ----------

create function public.ao_criar_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from auth.users where id <> new.id) then
    raise exception 'Este projeto aceita apenas um usuário.';
  end if;
  insert into public.profiles (user_id) values (new.id);
  return new;
end;
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.ao_criar_usuario();

-- ---------- Funções internas (somente Edge Functions, via service_role) ----------

create function public.salvar_credenciais_pluggy(p_user uuid, p_client_id text, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := 'pluggy_secret_' || p_user::text;
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = v_nome;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_nome, 'Client Secret da Pluggy');
  else
    perform vault.update_secret(v_id, p_secret);
  end if;

  insert into public.pluggy_credentials (user_id, client_id, secret_id, atualizado_em)
  values (p_user, p_client_id, v_id, now())
  on conflict (user_id) do update
    set client_id = excluded.client_id,
        secret_id = excluded.secret_id,
        atualizado_em = now();
end;
$$;

create function public.obter_credenciais_pluggy(p_user uuid)
returns table (client_id text, client_secret text)
language sql
security definer
set search_path = ''
as $$
  select c.client_id, s.decrypted_secret
  from public.pluggy_credentials c
  join vault.decrypted_secrets s on s.id = c.secret_id
  where c.user_id = p_user;
$$;

create function public.obter_cron_secret()
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret';
$$;

-- Chamada pelo agendamento diário: dispara a Edge Function sync.
create function public.disparar_sync_diario()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/sync',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 5000
  );
end;
$$;

-- Guarda o endereço do projeto, cria o segredo do agendamento e agenda
-- a sincronização diária às 06:00 de Brasília (09:00 UTC).
create function public.garantir_agendamento(p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'project_url';
  if v_id is null then
    perform vault.create_secret(p_url, 'project_url', 'URL do projeto para o agendamento');
  else
    perform vault.update_secret(v_id, p_url);
  end if;

  if not exists (select 1 from vault.secrets where name = 'cron_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'cron_secret',
      'Segredo do agendamento diário'
    );
  end if;

  perform cron.schedule('sync-diario', '0 9 * * *', 'select public.disparar_sync_diario()');
end;
$$;

-- Apaga transações que sumiram da Pluggy dentro da janela sincronizada
-- (ex.: lançamento pendente que ganhou id novo ao ser confirmado).
create function public.remover_transacoes_ausentes(p_account text, p_desde timestamptz, p_ids text[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd int;
begin
  delete from public.transactions
  where account_id = p_account
    and data >= p_desde + interval '1 day'
    and not (id = any (coalesce(p_ids, '{}')));
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

-- Marca a mesma conta vinda por duas conexões (ex.: Inter).
-- Fica valendo a mais antiga; as transações da duplicada são descartadas.
create function public.marcar_contas_duplicadas(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with ranqueadas as (
    select id,
           first_value(id) over (partition by chave_dedup order by criado_em, id) as principal
    from public.accounts
    where user_id = p_user
  )
  update public.accounts a
     set duplicada_de = nullif(r.principal, a.id)
    from ranqueadas r
   where r.id = a.id
     and a.duplicada_de is distinct from nullif(r.principal, a.id);

  delete from public.transactions t
   using public.accounts a
   where a.id = t.account_id
     and a.user_id = p_user
     and a.duplicada_de is not null;
end;
$$;

-- Depois de cada sincronização: regras de categoria e movimentos internos.
create function public.pos_sincronizacao(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.marcar_contas_duplicadas(p_user);

  -- Regras de categoria (a regra com o texto mais longo vence).
  update public.transactions t
     set categoria_propria_id = (
           select r.category_id
             from public.category_rules r
            where r.user_id = t.user_id
              and t.descricao ilike '%' || r.texto_contem || '%'
            order by length(r.texto_contem) desc, r.criado_em desc
            limit 1)
   where t.user_id = p_user
     and not t.categoria_manual;

  -- Movimentos internos: recalcula do zero.
  update public.transactions
     set movimento_interno = false, par_id = null
   where user_id = p_user
     and (movimento_interno or par_id is not null);

  -- 1) Categoria da Pluggy: transferência para a mesma pessoa ou pagamento de fatura.
  update public.transactions t
     set movimento_interno = true
    from public.pluggy_categories c
   where t.user_id = p_user
     and c.id = t.pluggy_categoria_id
     and (c.descricao ilike '%same person%'
          or c.descricao ilike '%credit card payment%'
          or c.pai_descricao ilike '%same person%');

  -- 2) Pagamento recebido na conta do cartão.
  update public.transactions t
     set movimento_interno = true
    from public.accounts a
   where a.id = t.account_id
     and t.user_id = p_user
     and a.tipo = 'CREDIT'
     and t.sentido = 'entrada'
     and t.descricao ilike '%pagamento%';

  -- 3) Pix/TED em que o outro lado tem o seu CPF.
  update public.transactions t
     set movimento_interno = true
   where t.user_id = p_user
     and exists (
       select 1 from public.accounts a
        where a.user_id = p_user
          and a.titular_documento is not null
          and a.titular_documento = case when t.sentido = 'saida'
                                         then t.recebedor_documento
                                         else t.pagador_documento end);

  -- 4) Pares: saída numa conta e entrada de mesmo valor em outra conta sua, em até 2 dias.
  with candidatas as (
    select t.id, t.account_id, t.data, t.valor, t.sentido
      from public.transactions t
      join public.accounts a on a.id = t.account_id
     where t.user_id = p_user
       and a.tipo = 'BANK'
       and a.duplicada_de is null
       and (t.forma_pagamento in ('pix', 'transferencia')
            or t.descricao ~* '(pix|ted|doc|transf)')
  ),
  por_saida as (
    select distinct on (s.id) s.id as saida_id, e.id as entrada_id,
           abs(extract(epoch from e.data - s.data)) as distancia
      from candidatas s
      join candidatas e
        on s.sentido = 'saida'
       and e.sentido = 'entrada'
       and e.account_id <> s.account_id
       and e.valor = s.valor
       and e.data between s.data - interval '1 day' and s.data + interval '2 days'
     order by s.id, distancia
  ),
  pares as (
    select distinct on (entrada_id) saida_id, entrada_id
      from por_saida
     order by entrada_id, distancia
  ),
  lados as (
    select saida_id as id, entrada_id as outro from pares
    union all
    select entrada_id, saida_id from pares
  )
  update public.transactions t
     set movimento_interno = true, par_id = l.outro
    from lados l
   where t.id = l.id;
end;
$$;

-- Nenhuma dessas funções pode ser chamada pelo app, só pelas Edge Functions.
revoke execute on function public.ao_criar_usuario() from public, anon, authenticated;
revoke execute on function public.salvar_credenciais_pluggy(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.obter_credenciais_pluggy(uuid) from public, anon, authenticated;
revoke execute on function public.obter_cron_secret() from public, anon, authenticated;
revoke execute on function public.disparar_sync_diario() from public, anon, authenticated;
revoke execute on function public.garantir_agendamento(text) from public, anon, authenticated;
revoke execute on function public.remover_transacoes_ausentes(text, timestamptz, text[]) from public, anon, authenticated;
revoke execute on function public.marcar_contas_duplicadas(uuid) from public, anon, authenticated;
revoke execute on function public.pos_sincronizacao(uuid) from public, anon, authenticated;

grant execute on function public.salvar_credenciais_pluggy(uuid, text, text) to service_role;
grant execute on function public.obter_credenciais_pluggy(uuid) to service_role;
grant execute on function public.obter_cron_secret() to service_role;
grant execute on function public.garantir_agendamento(text) to service_role;
grant execute on function public.remover_transacoes_ausentes(text, timestamptz, text[]) to service_role;
grant execute on function public.marcar_contas_duplicadas(uuid) to service_role;
grant execute on function public.pos_sincronizacao(uuid) to service_role;
