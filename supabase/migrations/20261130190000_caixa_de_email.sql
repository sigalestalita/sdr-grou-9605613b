-- Caixa de e-mail no Compass (/cs-emails): conversas, lido/arquivado, envio.
--
-- Privacidade: a caixa é da pessoa. Ela lê tudo da própria caixa; os outros
-- (gestão inclusive) só veem os e-mails ligados a um cliente que podem ver.
-- Caixa compartilhada (sem dono) segue para o time de CS.

ALTER TABLE public.cs_emails
  ADD COLUMN IF NOT EXISTS in_reply_to text,
  ADD COLUMN IF NOT EXISTS referencias text[],
  ADD COLUMN IF NOT EXISTS thread_key text,
  ADD COLUMN IF NOT EXISTS lido_em timestamptz,
  ADD COLUMN IF NOT EXISTS arquivado_em timestamptz,
  ADD COLUMN IF NOT EXISTS anexos jsonb,
  ADD COLUMN IF NOT EXISTS enviado_pelo_compass boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS cs_emails_caixa ON public.cs_emails (mailbox, received_at DESC);
CREATE INDEX IF NOT EXISTS cs_emails_thread ON public.cs_emails (thread_key, received_at);
CREATE INDEX IF NOT EXISTS cs_emails_message_id ON public.cs_emails (message_id);

/** Assunto sem "Re:", "Fwd:", "RES:", "ENC:"… (para juntar a conversa). */
CREATE OR REPLACE FUNCTION public.assunto_base(_s text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(trim(regexp_replace(coalesce(_s, ''), '^\s*((re|res|fw|fwd|enc|rv|tr|aw)\s*(\[\d+\])?\s*:\s*)+', '', 'i')))
$$;

/** Conversa: a do e-mail respondido (In-Reply-To/References); senão caixa + assunto. */
CREATE OR REPLACE FUNCTION public.cs_emails_thread() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.thread_key IS NULL THEN
    SELECT e.thread_key INTO NEW.thread_key FROM cs_emails e
     WHERE e.thread_key IS NOT NULL
       AND (e.message_id = NEW.in_reply_to OR (NEW.referencias IS NOT NULL AND e.message_id = ANY(NEW.referencias)))
     LIMIT 1;
  END IF;
  IF NEW.thread_key IS NULL THEN
    NEW.thread_key := md5(coalesce(lower(NEW.mailbox), '') || '|' || assunto_base(NEW.subject));
  END IF;
  -- O que a própria caixa enviou já nasce lido.
  IF NEW.direction = 'outbound' AND NEW.lido_em IS NULL THEN NEW.lido_em := coalesce(NEW.received_at, now()); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cs_emails_thread ON public.cs_emails;
CREATE TRIGGER cs_emails_thread BEFORE INSERT ON public.cs_emails
  FOR EACH ROW EXECUTE FUNCTION public.cs_emails_thread();

UPDATE public.cs_emails
   SET thread_key = md5(coalesce(lower(mailbox), '') || '|' || assunto_base(subject))
 WHERE thread_key IS NULL;
UPDATE public.cs_emails SET lido_em = received_at WHERE direction = 'outbound' AND lido_em IS NULL;

-- Leitura: a própria caixa; dos outros, só o que é de cliente visível; caixa sem dono, time de CS.
DROP POLICY IF EXISTS cs_emails_leitura_todos ON public.cs_emails;
DROP POLICY IF EXISTS cs_emails_read ON public.cs_emails;
CREATE POLICY cs_emails_read ON public.cs_emails FOR SELECT TO authenticated USING (
  owner_user_id = auth.uid()
  OR (client_uid IS NOT NULL AND cs_can_see_client(client_uid))
  OR (owner_user_id IS NULL AND client_uid IS NULL AND can_access_module(auth.uid(), 'cs'::app_team))
);

NOTIFY pgrst, 'reload schema';
