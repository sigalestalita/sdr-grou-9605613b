CREATE OR REPLACE FUNCTION public.cs_apply_evidence()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_cfg jsonb := public.cs_evidence_config();
  v_ahead interval := make_interval(hours => COALESCE((v_cfg->>'antecedencia_horas')::int, 72));
  v_week date;
BEGIN
  IF NEW.event_type NOT IN ('email_enviado', 'whatsapp_enviado', 'reuniao_realizada') THEN
    RETURN NEW;
  END IF;
  -- E-mail de jornada ou de automação não é contato humano: não conta como evidência.
  IF COALESCE(NEW.metadata->>'origem', '') IN ('jornada', 'automacao') THEN
    RETURN NEW;
  END IF;

  UPDATE public.cs_clients
     SET last_contact_at = NEW.occurred_at
   WHERE client_uid = NEW.client_uid
     AND (last_contact_at IS NULL OR last_contact_at < NEW.occurred_at);

  UPDATE public.cs_tasks t
     SET status = 'concluida', done_at = NEW.occurred_at, done_by = NEW.author_id,
         completed_via = 'evidencia', evidence_event_id = NEW.id, evidence_at = NEW.occurred_at
   WHERE t.client_uid = NEW.client_uid
     AND t.status = 'pendente'
     AND t.task_type = NEW.channel
     AND t.due_at <= NEW.occurred_at + v_ahead
     AND (t.contact_id IS NULL OR (NEW.metadata->>'contact_id') IS NULL
          OR t.contact_id::text = NEW.metadata->>'contact_id');

  v_week := (date_trunc('week', (NEW.occurred_at AT TIME ZONE 'America/Sao_Paulo'))::date);
  UPDATE public.cs_cadence_tasks k
     SET done = true, done_at = NEW.occurred_at, done_by = NEW.author_id,
         done_via = 'evidencia', evidence_event_id = NEW.id
   WHERE k.client_uid = NEW.client_uid
     AND NOT k.done
     AND k.week_start BETWEEN v_week - 1 AND v_week + 1
     AND (k.channel IS NULL OR k.channel = NEW.channel);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cs_email_to_timeline()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_out boolean := NEW.direction = 'outbound';
  v_contact uuid;
BEGIN
  IF NEW.client_uid IS NULL THEN RETURN NEW; END IF;
  SELECT c.id INTO v_contact FROM public.cs_contacts c
   WHERE c.client_uid = NEW.client_uid
     AND lower(c.email) = ANY (
       CASE WHEN v_out THEN NEW.to_emails ELSE ARRAY[lower(COALESCE(NEW.from_email, ''))] END)
   LIMIT 1;
  INSERT INTO public.cs_timeline_events
    (client_uid, author_id, event_type, channel, title, description, occurred_at, metadata)
  VALUES (
    NEW.client_uid,
    CASE WHEN v_out THEN NEW.owner_user_id END,
    CASE WHEN v_out THEN 'email_enviado' ELSE 'email_recebido' END,
    'email',
    CASE WHEN v_out THEN 'E-mail enviado' ELSE 'E-mail recebido' END
      || COALESCE(': ' || NULLIF(NEW.subject, ''), ''),
    NULLIF(NEW.snippet, ''),
    NEW.received_at,
    jsonb_build_object(
      'source', 'cs_emails', 'source_id', NEW.id::text, 'direction', NEW.direction,
      'contact_id', v_contact, 'from', NEW.from_email, 'to', to_jsonb(NEW.to_emails),
      'mailbox', NEW.mailbox, 'automatico', true,
      'origem', CASE WHEN NEW.message_id LIKE 'journey:%' THEN 'jornada' END)
  )
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$function$;