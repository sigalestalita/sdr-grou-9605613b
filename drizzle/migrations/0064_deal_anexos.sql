create table if not exists public.deal_anexos (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  tipo text not null default 'proposta' check (tipo in ('proposta','oc','contrato','outro')),
  nome text not null,
  caminho text not null unique,
  tamanho integer,
  mime text,
  observacao text,
  criado_por uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists deal_anexos_deal_idx on public.deal_anexos(deal_id, created_at desc);
alter table public.deal_anexos enable row level security;
drop policy if exists deal_anexos_read on public.deal_anexos;
create policy deal_anexos_read on public.deal_anexos for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id));
drop policy if exists deal_anexos_insert on public.deal_anexos;
create policy deal_anexos_insert on public.deal_anexos for insert to authenticated
  with check (criado_por = auth.uid() and exists (select 1 from public.deals d where d.id = deal_id));
drop policy if exists deal_anexos_delete on public.deal_anexos;
create policy deal_anexos_delete on public.deal_anexos for delete to authenticated
  using (criado_por = auth.uid() or public.is_manager(auth.uid()));