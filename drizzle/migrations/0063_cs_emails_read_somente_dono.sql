drop policy if exists cs_emails_read on public.cs_emails;
create policy cs_emails_read on public.cs_emails for select to authenticated using (owner_user_id = auth.uid());