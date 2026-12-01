-- Agenda do CS pela conta de serviço do Google Workspace (delegação em todo o domínio).
-- Aplicada pelo painel do banco em 01/12/2026; este arquivo é o registro.

-- Detalhes do evento profissional e vínculo com o CRM (contato e empresa, além da ficha do CS).
ALTER TABLE public.cs_calendly_events
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS privado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS crm_contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS cs_calendly_events_company_idx ON public.cs_calendly_events (company_id);
CREATE INDEX IF NOT EXISTS cs_calendly_events_crm_contact_idx ON public.cs_calendly_events (crm_contact_id);

-- Log de cada sincronização, por colaborador.
CREATE TABLE IF NOT EXISTS public.google_agenda_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  fonte text NOT NULL,          -- delegacao | oauth | ics | nenhuma
  status text NOT NULL,         -- ok | erro | provisorio | ignorado
  origem text NOT NULL DEFAULT 'automatica', -- automatica | manual
  eventos integer NOT NULL DEFAULT 0,
  privados integer NOT NULL DEFAULT 0,
  vinculados integer NOT NULL DEFAULT 0,
  substituidos integer NOT NULL DEFAULT 0,
  removidos integer NOT NULL DEFAULT 0,
  erro text,
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  duracao_ms integer
);
CREATE INDEX IF NOT EXISTS google_agenda_sync_logs_user_idx
  ON public.google_agenda_sync_logs (user_id, iniciado_em DESC);
ALTER TABLE public.google_agenda_sync_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS google_agenda_sync_logs_read ON public.google_agenda_sync_logs;
CREATE POLICY google_agenda_sync_logs_read ON public.google_agenda_sync_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_manager(auth.uid()));
-- Escrita só pelo servidor (service role): sem política de insert/update/delete.

-- Vínculo automático pelos e-mails dos participantes: ficha do CS (como antes) e
-- também contato/empresa do CRM. Evento particular não é vinculado. E-mail da Grou
-- não vincula ninguém.
CREATE OR REPLACE FUNCTION public.cs_link_calendar_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_emails text[];
  v_contact record;
  v_crm record;
BEGIN
  IF NEW.privado THEN
    NEW.client_uid := NULL; NEW.contact_id := NULL; NEW.crm_contact_id := NULL; NEW.company_id := NULL;
    RETURN NEW;
  END IF;
  SELECT array_agg(DISTINCT lower(e)) INTO v_emails
  FROM (
    SELECT jsonb_array_elements(COALESCE(NEW.attendees, '[]'::jsonb))->>'email' AS e
    UNION ALL SELECT NEW.invitee_email
  ) x
  WHERE e IS NOT NULL AND e <> '' AND lower(e) NOT LIKE '%@grougp.com.br';
  IF v_emails IS NULL THEN RETURN NEW; END IF;

  SELECT c.client_uid, c.id INTO v_contact
  FROM public.cs_contacts c
  JOIN public.cs_clients cl ON cl.client_uid = c.client_uid AND cl.ativo
  WHERE lower(c.email) = ANY (v_emails)
  ORDER BY c.ativo_no_cliente DESC NULLS LAST, c.updated_at DESC
  LIMIT 1;
  IF v_contact.client_uid IS NOT NULL THEN
    NEW.client_uid := v_contact.client_uid;
    NEW.contact_id := v_contact.id;
    IF NEW.invitee_email IS NULL THEN
      SELECT c.email, c.nome INTO NEW.invitee_email, NEW.invitee_name
      FROM public.cs_contacts c WHERE c.id = v_contact.id;
    END IF;
  END IF;

  SELECT ct.id, ct.company_id INTO v_crm
  FROM public.contacts ct
  WHERE lower(ct.email) = ANY (v_emails) AND coalesce(ct.ativo, true)
  ORDER BY (ct.company_id IS NOT NULL) DESC, ct.id
  LIMIT 1;
  NEW.crm_contact_id := v_crm.id;
  NEW.company_id := coalesce(
    v_crm.company_id,
    (SELECT cl.company_id FROM public.cs_clients cl WHERE cl.client_uid = NEW.client_uid)
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS cs_calendar_link ON public.cs_calendly_events;
CREATE TRIGGER cs_calendar_link BEFORE INSERT OR UPDATE OF attendees, invitee_email, privado
  ON public.cs_calendly_events FOR EACH ROW EXECUTE FUNCTION public.cs_link_calendar_event();

-- Sincronização automática (Calendly + Google Agenda do CS) a cada 15 minutos.
SELECT cron.unschedule('sync-agenda-cs') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sync-agenda-cs');
SELECT cron.schedule('sync-agenda-cs', '4,19,34,49 * * * *', $cron$
  SELECT net.http_post(
    url := 'https://project--773e2ce3-3b97-4224-ac14-c22657fc102a.lovable.app/api/public/hooks/sync-agenda?token=' || (SELECT value->>'token' FROM public.cs_settings WHERE key = 'email_inbound'),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$cron$);
