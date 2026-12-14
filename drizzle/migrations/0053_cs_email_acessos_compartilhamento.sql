create table if not exists public.cs_email_acessos (
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  viewer_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_user_id, viewer_user_id)
);
alter table public.cs_email_acessos enable row level security;
create policy cs_email_acessos_read on public.cs_email_acessos for select to authenticated
  using (owner_user_id = auth.uid() or viewer_user_id = auth.uid() or public.is_manager(auth.uid()));

create or replace function public.pode_ver_caixa(_owner uuid, _viewer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select _owner is not null and exists (
    select 1 from public.cs_email_acessos a where a.owner_user_id = _owner and a.viewer_user_id = _viewer)
$$;

drop policy if exists cs_emails_read on public.cs_emails;
create policy cs_emails_read on public.cs_emails for select to authenticated using (
  owner_user_id = auth.uid()
  or public.pode_ver_caixa(owner_user_id, auth.uid())
  or (client_uid is not null and public.cs_can_see_client(client_uid))
  or (owner_user_id is null and client_uid is null and public.can_access_module(auth.uid(), 'cs'::app_team))
);

insert into public.cs_email_acessos (owner_user_id, viewer_user_id) values
  ('1664e4e9-ea2c-4bb9-a83c-57ffa8162dd0', '00416062-c5cf-4e56-a515-9084491d55d0'),
  ('ce8d4ac9-67a2-4ca8-9fe3-4b743c321622', '00416062-c5cf-4e56-a515-9084491d55d0')
on conflict do nothing;