alter table public.cs_emails
  add column if not exists company_id uuid references public.companies(id) on delete set null,
  add column if not exists contact_id uuid references public.contacts(id) on delete set null;
create index if not exists cs_emails_company_id_idx on public.cs_emails (company_id, received_at desc);
create index if not exists cs_emails_contact_id_idx on public.cs_emails (contact_id);

drop policy if exists cs_emails_read on public.cs_emails;
create policy cs_emails_read on public.cs_emails for select to authenticated using (
  owner_user_id = auth.uid()
  or public.pode_ver_caixa(owner_user_id, auth.uid())
  or (client_uid is not null and public.cs_can_see_client(client_uid))
  or (company_id is not null and public.pode_ver_empresas(auth.uid()))
  or (owner_user_id is null and client_uid is null and public.can_access_module(auth.uid(), 'cs'::app_team))
);