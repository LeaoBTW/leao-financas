-- =====================================================================
-- Comprovantes anexados às transações (fotos comprimidas e PDFs)
-- =====================================================================
-- Os arquivos ficam no Storage do Supabase (1 GB grátis, separado dos 500 MB do banco),
-- num "bucket" privado: cada usuário só vê a própria pasta (<id do usuário>/...).
-- A tabela guarda o tamanho de cada arquivo para o app mostrar o espaço usado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 2097152, array['image/webp', 'image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy "comprovantes: ler os seus" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "comprovantes: enviar para a sua pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "comprovantes: apagar os seus" on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create table public.comprovantes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_id text references public.transactions (id) on delete set null,
  data_transacao timestamptz,          -- guardada à parte: filtra por período mesmo se a transação sumir
  caminho text not null unique,        -- caminho no Storage
  tipo text not null check (tipo in ('imagem', 'pdf')),
  tamanho integer not null check (tamanho > 0),
  nome text,
  criado_em timestamptz not null default now()
);

create index comprovantes_transacao on public.comprovantes (transaction_id);
create index comprovantes_usuario on public.comprovantes (user_id, data_transacao);

alter table public.comprovantes enable row level security;
create policy "dono" on public.comprovantes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.comprovantes to authenticated;
grant all on public.comprovantes to service_role;
