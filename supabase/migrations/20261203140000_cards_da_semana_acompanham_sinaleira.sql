-- Card aberto do Kanban de CS acompanhava a cor da criação. A sinaleira muda
-- a ficha e a mescla traz o card da ficha descartada; cor, título e urgência
-- da semana corrente passam a seguir a ficha que ficou. Concluído e semana
-- passada não mudam. O texto abaixo é o da 1ª semana nessa cor; o aplicativo
-- regrava o texto fino da cadência (semanas na cor, tendência) no sync e
-- logo depois da mescla.

CREATE OR REPLACE FUNCTION public.cs_texto_do_card_pela_cor(_cor text)
RETURNS TABLE (urgency text, title text)
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path TO 'public'
AS $$
  SELECT
    CASE _cor
      WHEN 'vermelho' THEN 'urgente'
      ELSE 'nenhuma'
    END,
    CASE _cor
      WHEN 'vermelho' THEN 'Contato de diagnóstico em até 5 dias úteis — as 5 perguntas do vermelho.'
      WHEN 'preto' THEN 'Fila de reativação: tratar como recompra com o Executivo, não como uso baixo.'
      WHEN 'sem_dado' THEN 'Verificar sincronização da sinaleira antes de agir.'
      ELSE 'Observar a próxima leitura da sinaleira.'
    END;
$$;

REVOKE ALL ON FUNCTION public.cs_texto_do_card_pela_cor(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cs_texto_do_card_pela_cor(text) TO service_role;

CREATE OR REPLACE FUNCTION public.mesclar_clientes_cs(_fica text, _sai text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  f cs_clients; s cs_clients; n integer; total integer := 0;
  t text;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_manager(auth.uid()) THEN
    RAISE EXCEPTION 'Só a gestão mescla fichas';
  END IF;
  SELECT * INTO f FROM cs_clients WHERE client_uid = _fica;
  SELECT * INTO s FROM cs_clients WHERE client_uid = _sai;
  IF f.id IS NULL OR s.id IS NULL OR _fica = _sai THEN RAISE EXCEPTION 'Fichas inválidas'; END IF;

  -- Contatos repetidos (mesmo contato da base ou mesmo e-mail): aponta as
  -- referências para o da ficha que fica e apaga o repetido.
  DROP TABLE IF EXISTS _dup;
  CREATE TEMP TABLE _dup ON COMMIT DROP AS
    SELECT cs.id sai_id, (
      SELECT cf.id FROM cs_contacts cf WHERE cf.client_uid = _fica
        AND ((cs.contact_id IS NOT NULL AND cf.contact_id = cs.contact_id)
          OR (cs.email IS NOT NULL AND cf.email IS NOT NULL AND lower(cf.email) = lower(cs.email)))
      LIMIT 1) fica_id
    FROM cs_contacts cs WHERE cs.client_uid = _sai;
  DELETE FROM _dup WHERE fica_id IS NULL;
  UPDATE cs_tasks x SET contact_id = d.fica_id FROM _dup d WHERE x.contact_id = d.sai_id;
  UPDATE cs_meetings x SET contact_id = d.fica_id FROM _dup d WHERE x.contact_id = d.sai_id;
  UPDATE cs_reuniao_ofertas x SET contact_id = d.fica_id FROM _dup d WHERE x.contact_id = d.sai_id;
  UPDATE cs_calendly_events x SET contact_id = d.fica_id FROM _dup d WHERE x.contact_id = d.sai_id;
  UPDATE cs_masterclass_participations x SET contact_id = d.fica_id FROM _dup d WHERE x.contact_id = d.sai_id;
  UPDATE cs_journey_emails x SET contact_id = d.fica_id FROM _dup d WHERE x.contact_id = d.sai_id;
  UPDATE cs_contacts cf SET
      analista_pda = cf.analista_pda OR cs.analista_pda,
      tags = ARRAY(SELECT DISTINCT unnest(cf.tags || cs.tags))
    FROM _dup d JOIN cs_contacts cs ON cs.id = d.sai_id
    WHERE cf.id = d.fica_id;
  DELETE FROM cs_contacts WHERE id IN (SELECT sai_id FROM _dup);

  -- Tabelas com chave única por ficha: o que já existe na que fica prevalece.
  DELETE FROM cs_signal_snapshots a WHERE a.client_uid = _sai
    AND EXISTS (SELECT 1 FROM cs_signal_snapshots b WHERE b.client_uid = _fica AND b.week_start = a.week_start);
  DELETE FROM cs_cadence_tasks a WHERE a.client_uid = _sai
    AND EXISTS (SELECT 1 FROM cs_cadence_tasks b WHERE b.client_uid = _fica AND b.week_start = a.week_start);
  DELETE FROM cs_journey_emails a WHERE a.client_uid = _sai
    AND EXISTS (SELECT 1 FROM cs_journey_emails b WHERE b.client_uid = _fica AND b.email_id = a.email_id);
  DELETE FROM cs_plataforma_uso a WHERE a.client_uid = _sai
    AND EXISTS (SELECT 1 FROM cs_plataforma_uso b WHERE b.client_uid = _fica AND b.email = a.email);
  DELETE FROM cs_client_tags a WHERE a.client_uid = _sai
    AND EXISTS (SELECT 1 FROM cs_client_tags b WHERE b.client_uid = _fica AND b.tag = a.tag);

  FOREACH t IN ARRAY ARRAY['cs_alerts','cs_cadence_tasks','cs_calendly_events','cs_client_tags','cs_contacts',
    'cs_emails','cs_escalation_notices','cs_feature_offers','cs_journey_emails','cs_masterclass_participations',
    'cs_meetings','cs_oportunidades','cs_plataforma_uso','cs_records','cs_reuniao_ofertas','cs_sales',
    'cs_signal_snapshots','cs_tasks','cs_tickets','cs_timeline_events','whatsapp_conversations']
  LOOP
    EXECUTE format('UPDATE %I SET client_uid = $1 WHERE client_uid = $2', t) USING _fica, _sai;
    GET DIAGNOSTICS n = ROW_COUNT;
    total := total + n;
  END LOOP;
  UPDATE cs_clients SET parent_client_uid = _fica WHERE parent_client_uid = _sai;

  -- O que estiver vazio na que fica, vem da que sai. A cor da que fica permanece.
  UPDATE cs_clients SET
    rd_org_id = COALESCE(f.rd_org_id, s.rd_org_id),
    cnpj = COALESCE(f.cnpj, s.cnpj),
    cs_responsavel_id = COALESCE(f.cs_responsavel_id, s.cs_responsavel_id),
    comercial_responsavel_id = COALESCE(f.comercial_responsavel_id, s.comercial_responsavel_id),
    last_contact_at = GREATEST(f.last_contact_at, s.last_contact_at),
    updated_at = now()
  WHERE client_uid = _fica;
  -- Se o vínculo com o RD passou para a que fica, sai daqui; se a que fica já
  -- tinha o seu, este continua aqui (a sincronização segue mesclado_em).
  UPDATE cs_clients SET ativo = false, mesclado_em = _fica,
    rd_org_id = CASE WHEN f.rd_org_id IS NULL THEN NULL ELSE s.rd_org_id END, updated_at = now()
  WHERE client_uid = _sai;

  -- Card aberto herdado da ficha descartada não fica vermelho numa ficha verde.
  UPDATE cs_cadence_tasks k
     SET color = fica.current_signal::text,
         urgency = (SELECT x.urgency FROM public.cs_texto_do_card_pela_cor(fica.current_signal::text) x),
         title = (SELECT x.title FROM public.cs_texto_do_card_pela_cor(fica.current_signal::text) x)
    FROM cs_clients fica
   WHERE k.client_uid = _fica
     AND fica.client_uid = _fica
     AND NOT k.done
     AND k.week_start = (date_trunc('week', timezone('America/Sao_Paulo', now())))::date
     AND fica.current_signal IS NOT NULL
     AND fica.current_signal::text <> 'sem_dado'
     AND k.color IS DISTINCT FROM fica.current_signal::text;

  INSERT INTO cs_timeline_events (client_uid, author_id, event_type, channel, title, description, occurred_at, metadata)
  VALUES (_fica, auth.uid(), 'nota', 'observacao', 'Fichas mescladas',
          format('A ficha %s (%s) foi juntada a esta: %s registros movidos.', _sai, s.nome_empresa, total),
          now(), jsonb_build_object('mesclada', _sai, 'registros', total));
  RETURN jsonb_build_object('fica', _fica, 'sai', _sai, 'registros', total);
END $$;
REVOKE ALL ON FUNCTION public.mesclar_clientes_cs(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mesclar_clientes_cs(text, text) TO authenticated, service_role;

-- Os cards que já estavam travados na semana corrente (cor da ficha diferente,
-- sem conclusão). Semana passada fica como registro.
UPDATE public.cs_cadence_tasks k
   SET color = fica.current_signal::text,
       urgency = (SELECT x.urgency FROM public.cs_texto_do_card_pela_cor(fica.current_signal::text) x),
       title = (SELECT x.title FROM public.cs_texto_do_card_pela_cor(fica.current_signal::text) x)
  FROM public.cs_clients fica
 WHERE k.client_uid = fica.client_uid
   AND NOT k.done
   AND k.week_start = (date_trunc('week', timezone('America/Sao_Paulo', now())))::date
   AND fica.current_signal IS NOT NULL
   AND fica.current_signal::text <> 'sem_dado'
   AND k.color IS DISTINCT FROM fica.current_signal::text;

NOTIFY pgrst, 'reload schema';
