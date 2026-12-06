-- Mescla de registros duplicados (empresa, contato, negócio).
--
-- O principal fica. Campo preenchido nele prevalece; campo vazio recebe o
-- valor do secundário. Os vínculos do secundário passam a apontar para o
-- principal (chave única que já existe no principal não vira duplicata).
-- O secundário é arquivado (ativo = false, quando a tabela tem isso), com
-- absorvido_por e arquivado_em — não é apagado.
--
-- RD Station: o id do secundário sai da linha arquivada. Se o principal não
-- tinha id, ele herda. Se os dois tinham ids diferentes, o do secundário fica
-- em registros_mesclados.sai_rd_id (e, para empresa, também em
-- empresas_mescladas). A sincronização resolve esse apelido no principal e
-- não recria nem reabre o arquivado.
--
-- Quem pode: gestão, super admin (is_manager) ou o time administrativo.
-- Consultoria não entra.
--
-- A tela antiga de empresas parecidas (mesclar_empresas) continua apagando a
-- duplicata. Esta função é o fluxo novo, que arquiva.
--
-- Versão 20261206130000: a 20261206120000 já é a da previsão de vendas
-- (deals.previsao_fechamento). Esta migration não mexe nessa coluna, nem no
-- gatilho deals_marca_edicao_manual, nem em previsao_ajustes. Em deals ela só
-- acrescenta absorvido_por e arquivado_em.
--
-- Pode rodar de novo: coluna, índice, tabela e política usam IF NOT EXISTS
-- ou DROP IF EXISTS antes de criar.
--
-- ROLLBACK: supabase/rollbacks/20261206130000_mesclar_registros.sql

CREATE OR REPLACE FUNCTION public.pode_mesclar_registros(_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user_id IS NOT NULL
     AND (public.is_manager(_user_id) OR public.has_team(_user_id, 'administrativo'));
$$;
REVOKE ALL ON FUNCTION public.pode_mesclar_registros(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pode_mesclar_registros(uuid) TO authenticated, service_role;

-- Texto: o preenchido vence. Espaço em branco é vazio.
CREATE OR REPLACE FUNCTION public.mescla_texto(_a text, _b text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(nullif(btrim(coalesce(_a, '')), ''), nullif(btrim(coalesce(_b, '')), ''));
$$;

-- Dinheiro e contador: zero é vazio (o padrão da coluna), qualquer outro valor conta.
CREATE OR REPLACE FUNCTION public.mescla_dinheiro(_a numeric, _b numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN _a IS NOT NULL AND _a <> 0 THEN _a
    WHEN _b IS NOT NULL AND _b <> 0 THEN _b
    ELSE coalesce(_a, _b)
  END;
$$;

-- Listas: o principal vem primeiro. Repetido (sem diferenciar maiúsculas) fica com a grafia dele.
CREATE OR REPLACE FUNCTION public.mescla_textos(_a text[], _b text[])
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce((
    SELECT array_agg(x ORDER BY o)
    FROM (
      SELECT DISTINCT ON (lower(x)) x, o
      FROM (
        SELECT btrim(e) AS x, i::int AS o
        FROM unnest(coalesce(_a, '{}')) WITH ORDINALITY t(e, i)
        WHERE e IS NOT NULL AND btrim(e) <> ''
        UNION ALL
        SELECT btrim(e), (100000 + i)::int
        FROM unnest(coalesce(_b, '{}')) WITH ORDINALITY t(e, i)
        WHERE e IS NOT NULL AND btrim(e) <> ''
      ) s
      ORDER BY lower(x), o
    ) d
  ), '{}'::text[]);
$$;

-- Tira a linha do secundário que bateria numa chave única e reaponte o resto.
CREATE OR REPLACE FUNCTION public.mescla_reapontar(_tabela regclass, _coluna name, _fica uuid, _sai uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  idx record;
  outros text;
  n integer := 0;
BEGIN
  FOR idx IN
    SELECT i.indkey
    FROM pg_index i
    WHERE i.indrelid = _tabela
      AND i.indisunique
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
      AND NOT (0 = ANY (i.indkey))
      AND EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = _tabela AND a.attname = _coluna AND a.attnum = ANY (i.indkey)
      )
  LOOP
    SELECT string_agg(format('s.%1$I IS NOT NULL AND f.%1$I = s.%1$I', a.attname), ' AND ')
      INTO outros
    FROM unnest(idx.indkey) AS u(attnum)
    JOIN pg_attribute a ON a.attrelid = _tabela AND a.attnum = u.attnum
    WHERE a.attname <> _coluna::text;

    IF outros IS NULL THEN
      EXECUTE format(
        'DELETE FROM %s s WHERE s.%I = $2 AND EXISTS (SELECT 1 FROM %s f WHERE f.%I = $1)',
        _tabela, _coluna, _tabela, _coluna
      ) USING _fica, _sai;
    ELSE
      EXECUTE format(
        'DELETE FROM %s s WHERE s.%I = $2 AND EXISTS (SELECT 1 FROM %s f WHERE f.%I = $1 AND %s)',
        _tabela, _coluna, _tabela, _coluna, outros
      ) USING _fica, _sai;
    END IF;
  END LOOP;

  EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', _tabela, _coluna, _coluna)
    USING _fica, _sai;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.mescla_reapontar(regclass, name, uuid, uuid) FROM public, anon;

CREATE OR REPLACE FUNCTION public.mescla_reapontar_fks(_alvo regclass, _fica uuid, _sai uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  t record;
  n integer;
  movidos jsonb := '{}'::jsonb;
BEGIN
  FOR t IN
    SELECT c.conrelid::regclass AS tabela, a.attname AS coluna
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.confrelid = _alvo
      AND array_length(c.conkey, 1) = 1
  LOOP
    n := public.mescla_reapontar(t.tabela, t.coluna, _fica, _sai);
    IF n > 0 THEN
      movidos := movidos || jsonb_build_object(t.tabela::text || '.' || t.coluna, n);
    END IF;
  END LOOP;
  RETURN movidos;
END $$;
REVOKE ALL ON FUNCTION public.mescla_reapontar_fks(regclass, uuid, uuid) FROM public, anon;

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS absorvido_por uuid REFERENCES public.companies(id),
  ADD COLUMN IF NOT EXISTS arquivado_em timestamptz;
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS absorvido_por uuid REFERENCES public.contacts(id),
  ADD COLUMN IF NOT EXISTS arquivado_em timestamptz;
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS absorvido_por uuid REFERENCES public.deals(id),
  ADD COLUMN IF NOT EXISTS arquivado_em timestamptz;

CREATE INDEX IF NOT EXISTS companies_absorvido_idx ON public.companies (absorvido_por) WHERE absorvido_por IS NOT NULL;
CREATE INDEX IF NOT EXISTS contacts_absorvido_idx ON public.contacts (absorvido_por) WHERE absorvido_por IS NOT NULL;
CREATE INDEX IF NOT EXISTS deals_absorvido_idx ON public.deals (absorvido_por) WHERE absorvido_por IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.registros_mesclados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade text NOT NULL CHECK (entidade IN ('empresa', 'contato', 'negocio')),
  fica_id uuid NOT NULL,
  sai_id uuid NOT NULL,
  sai_nome text,
  sai_rd_id text,
  sai_dados jsonb NOT NULL,
  movidos jsonb NOT NULL DEFAULT '{}'::jsonb,
  mesclado_por uuid,
  mesclado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS registros_mesclados_rd_idx
  ON public.registros_mesclados (entidade, sai_rd_id) WHERE sai_rd_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS registros_mesclados_fica_idx
  ON public.registros_mesclados (entidade, fica_id);
ALTER TABLE public.registros_mesclados ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.registros_mesclados TO authenticated;
GRANT ALL ON public.registros_mesclados TO service_role;
DROP POLICY IF EXISTS registros_mesclados_ler ON public.registros_mesclados;
CREATE POLICY registros_mesclados_ler ON public.registros_mesclados
  FOR SELECT TO authenticated USING (public.pode_mesclar_registros(auth.uid()));

-- A junção de fichas do CS passa a aceitar quem pode mesclar registros
-- (a mescla de empresas chama juntar_fichas_da_empresa, que chama esta).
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
  IF auth.uid() IS NOT NULL
     AND NOT public.pode_mesclar_registros(auth.uid())
     AND current_user NOT IN ('postgres', 'service_role')
     AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Só a gestão, o administrativo e o super admin mesclam fichas';
  END IF;
  SELECT * INTO f FROM cs_clients WHERE client_uid = _fica;
  SELECT * INTO s FROM cs_clients WHERE client_uid = _sai;
  IF f.id IS NULL OR s.id IS NULL OR _fica = _sai THEN RAISE EXCEPTION 'Fichas inválidas'; END IF;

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

  UPDATE cs_clients SET
    rd_org_id = COALESCE(f.rd_org_id, s.rd_org_id),
    cnpj = COALESCE(f.cnpj, s.cnpj),
    cs_responsavel_id = COALESCE(f.cs_responsavel_id, s.cs_responsavel_id),
    comercial_responsavel_id = COALESCE(f.comercial_responsavel_id, s.comercial_responsavel_id),
    last_contact_at = GREATEST(f.last_contact_at, s.last_contact_at),
    updated_at = now()
  WHERE client_uid = _fica;
  UPDATE cs_clients SET ativo = false, mesclado_em = _fica,
    rd_org_id = CASE WHEN f.rd_org_id IS NULL THEN NULL ELSE s.rd_org_id END, updated_at = now()
  WHERE client_uid = _sai;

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

CREATE OR REPLACE FUNCTION public.mesclar_registros(_entidade text, _fica uuid, _sais uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  sai_id uuid;
  movidos jsonb := '{}'::jsonb;
  parte jsonb;
  v_quem text;
  v_quando text;
  v_rotulo text;
  v_texto_fica text;
  v_texto_sai text;
  v_rd_fica text;
  v_rd_sai text;
  v_rd_final text;
  emp_fica uuid;
  emp_sai uuid;
  fica_emp companies;
  sai_emp companies;
  fica_ct contacts;
  sai_ct contacts;
  fica_ng deals;
  sai_ng deals;
BEGIN
  IF _entidade NOT IN ('empresa', 'contato', 'negocio') THEN
    RAISE EXCEPTION 'Entidade inválida';
  END IF;
  IF auth.uid() IS NOT NULL
     AND NOT public.pode_mesclar_registros(auth.uid())
     AND current_user NOT IN ('postgres', 'service_role')
     AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Só a gestão, o administrativo e o super admin mesclam registros';
  END IF;

  _sais := ARRAY(
    SELECT DISTINCT x FROM unnest(coalesce(_sais, '{}'::uuid[])) x
    WHERE x IS NOT NULL AND x <> _fica
  );
  IF coalesce(array_length(_sais, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Escolha ao menos um registro para arquivar';
  END IF;
  IF array_length(_sais, 1) > 20 THEN
    RAISE EXCEPTION 'Dá para mesclar até 20 registros de cada vez';
  END IF;

  SELECT coalesce(nullif(btrim(full_name), ''), nullif(btrim(email), ''), 'Alguém do Compass')
    INTO v_quem FROM profiles WHERE id = auth.uid();
  v_quem := coalesce(v_quem, 'Alguém do Compass');
  v_quando := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI');
  v_rotulo := CASE _entidade WHEN 'empresa' THEN 'empresa' WHEN 'contato' THEN 'contato' ELSE 'negócio' END;

  FOREACH sai_id IN ARRAY _sais LOOP
    IF _entidade = 'empresa' THEN
      IF _fica < sai_id THEN
        SELECT * INTO fica_emp FROM companies WHERE id = _fica FOR UPDATE;
        SELECT * INTO sai_emp FROM companies WHERE id = sai_id FOR UPDATE;
      ELSE
        SELECT * INTO sai_emp FROM companies WHERE id = sai_id FOR UPDATE;
        SELECT * INTO fica_emp FROM companies WHERE id = _fica FOR UPDATE;
      END IF;
      IF fica_emp.id IS NULL OR sai_emp.id IS NULL THEN RAISE EXCEPTION 'Empresa não encontrada'; END IF;
      IF fica_emp.absorvido_por IS NOT NULL THEN
        RAISE EXCEPTION 'O registro principal já foi mesclado em outro. Abra o registro que ficou.';
      END IF;
      IF sai_emp.absorvido_por IS NOT NULL THEN
        RAISE EXCEPTION 'Esse registro já foi mesclado em outro.';
      END IF;
      IF NOT fica_emp.ativo THEN
        RAISE EXCEPTION 'O registro principal está inativo. Escolha um registro ativo.';
      END IF;
      IF fica_emp.tipo_lead::text = 'consultoria' OR sai_emp.tipo_lead::text = 'consultoria' THEN
        RAISE EXCEPTION 'O Compass mescla empresas, não consultorias';
      END IF;

      v_rd_fica := nullif(btrim(coalesce(fica_emp.rd_org_id, '')), '');
      v_rd_sai := nullif(btrim(coalesce(sai_emp.rd_org_id, '')), '');
      v_rd_final := coalesce(v_rd_fica, v_rd_sai);
      IF v_rd_sai IS NOT NULL THEN
        UPDATE companies SET rd_org_id = NULL WHERE id = sai_id;
      END IF;

      UPDATE companies SET
        cnpj = public.mescla_texto(fica_emp.cnpj, sai_emp.cnpj),
        dominio = public.mescla_texto(fica_emp.dominio, sai_emp.dominio),
        site_url = public.mescla_texto(fica_emp.site_url, sai_emp.site_url),
        linkedin_url = public.mescla_texto(fica_emp.linkedin_url, sai_emp.linkedin_url),
        telefone = public.mescla_texto(fica_emp.telefone, sai_emp.telefone),
        cidade = public.mescla_texto(fica_emp.cidade, sai_emp.cidade),
        estado = public.mescla_texto(fica_emp.estado, sai_emp.estado),
        cep = public.mescla_texto(fica_emp.cep, sai_emp.cep),
        pais = public.mescla_texto(fica_emp.pais, sai_emp.pais),
        segmento = public.mescla_texto(fica_emp.segmento, sai_emp.segmento),
        porte = public.mescla_texto(fica_emp.porte, sai_emp.porte),
        num_funcionarios = coalesce(fica_emp.num_funcionarios, sai_emp.num_funcionarios),
        fonte_original = public.mescla_texto(fica_emp.fonte_original, sai_emp.fonte_original),
        regime_tributario = public.mescla_texto(fica_emp.regime_tributario, sai_emp.regime_tributario),
        rfm_seed = public.mescla_texto(fica_emp.rfm_seed, sai_emp.rfm_seed),
        sdr_original = public.mescla_texto(fica_emp.sdr_original, sai_emp.sdr_original),
        owner_original = public.mescla_texto(fica_emp.owner_original, sai_emp.owner_original),
        indicado_por = public.mescla_texto(fica_emp.indicado_por, sai_emp.indicado_por),
        pendencia_financeira = public.mescla_texto(fica_emp.pendencia_financeira, sai_emp.pendencia_financeira),
        unidade_codigo = public.mescla_texto(fica_emp.unidade_codigo, sai_emp.unidade_codigo),
        hubspot_id = public.mescla_texto(fica_emp.hubspot_id, sai_emp.hubspot_id),
        lifecycle = public.mescla_texto(fica_emp.lifecycle, sai_emp.lifecycle),
        sdr_user_id = coalesce(fica_emp.sdr_user_id, sai_emp.sdr_user_id),
        owner_user_id = coalesce(fica_emp.owner_user_id, sai_emp.owner_user_id),
        parent_company_id = CASE
          WHEN fica_emp.parent_company_id IS NOT NULL
           AND fica_emp.parent_company_id <> sai_id
           AND fica_emp.parent_company_id <> _fica THEN fica_emp.parent_company_id
          WHEN sai_emp.parent_company_id IS NOT NULL
           AND sai_emp.parent_company_id <> _fica
           AND sai_emp.parent_company_id <> sai_id THEN sai_emp.parent_company_id
          ELSE NULL
        END,
        analista_pda_declarado = coalesce(fica_emp.analista_pda_declarado, false) OR coalesce(sai_emp.analista_pda_declarado, false),
        iss_categoria_especial = coalesce(fica_emp.iss_categoria_especial, sai_emp.iss_categoria_especial),
        lifecycle_manual = CASE WHEN nullif(btrim(coalesce(fica_emp.lifecycle_manual, '')), '') IS NOT NULL THEN fica_emp.lifecycle_manual ELSE sai_emp.lifecycle_manual END,
        lifecycle_manual_em = CASE WHEN nullif(btrim(coalesce(fica_emp.lifecycle_manual, '')), '') IS NOT NULL THEN fica_emp.lifecycle_manual_em ELSE sai_emp.lifecycle_manual_em END,
        lifecycle_manual_motivo = CASE WHEN nullif(btrim(coalesce(fica_emp.lifecycle_manual, '')), '') IS NOT NULL THEN fica_emp.lifecycle_manual_motivo ELSE sai_emp.lifecycle_manual_motivo END,
        lifecycle_manual_por = CASE WHEN nullif(btrim(coalesce(fica_emp.lifecycle_manual, '')), '') IS NOT NULL THEN fica_emp.lifecycle_manual_por ELSE sai_emp.lifecycle_manual_por END,
        rd_org_id = v_rd_final,
        updated_at = now()
      WHERE id = _fica;

      parte := public.mescla_reapontar_fks('public.companies'::regclass, _fica, sai_id);
      movidos := movidos || parte;
      UPDATE companies SET parent_company_id = NULL
       WHERE id IN (_fica, sai_id) AND parent_company_id IN (_fica, sai_id);

      UPDATE companies SET
        ativo = false,
        absorvido_por = _fica,
        arquivado_em = now(),
        rd_org_id = NULL,
        updated_at = now()
      WHERE id = sai_id;

      -- Apelidos antigos que apontavam para a empresa arquivada passam a apontar para a que ficou.
      UPDATE registros_mesclados SET fica_id = _fica
       WHERE entidade = 'empresa' AND fica_id = sai_id;

      v_texto_fica := format(
        '%s mesclou o %s "%s" neste registro em %s (horário de Brasília). O registro que ficou é "%s" (id %s). O registro arquivado é "%s" (id %s).',
        v_quem, v_rotulo, sai_emp.nome, v_quando, fica_emp.nome, _fica, sai_emp.nome, sai_id);
      v_texto_sai := format(
        'Este registro foi arquivado porque %s o mesclou em "%s" (id %s) em %s (horário de Brasília).',
        v_quem, fica_emp.nome, _fica, v_quando);
      INSERT INTO company_activities (company_id, author_id, tipo, descricao, occurred_at)
      VALUES
        (_fica, auth.uid(), 'mescla', v_texto_fica, now()),
        (sai_id, auth.uid(), 'mescla', v_texto_sai, now());

      INSERT INTO registros_mesclados (entidade, fica_id, sai_id, sai_nome, sai_rd_id, sai_dados, movidos, mesclado_por)
      VALUES ('empresa', _fica, sai_id, sai_emp.nome, v_rd_sai, to_jsonb(sai_emp), parte, auth.uid());
      IF v_rd_sai IS NOT NULL THEN
        INSERT INTO empresas_mescladas (fica_id, sai_id, sai_nome, sai_rd_org_id, sai_dados, movidos, mesclado_por)
        VALUES (_fica, sai_id, sai_emp.nome, v_rd_sai, to_jsonb(sai_emp), parte, auth.uid());
      END IF;

    ELSIF _entidade = 'contato' THEN
      IF _fica < sai_id THEN
        SELECT * INTO fica_ct FROM contacts WHERE id = _fica FOR UPDATE;
        SELECT * INTO sai_ct FROM contacts WHERE id = sai_id FOR UPDATE;
      ELSE
        SELECT * INTO sai_ct FROM contacts WHERE id = sai_id FOR UPDATE;
        SELECT * INTO fica_ct FROM contacts WHERE id = _fica FOR UPDATE;
      END IF;
      IF fica_ct.id IS NULL OR sai_ct.id IS NULL THEN RAISE EXCEPTION 'Contato não encontrado'; END IF;
      IF fica_ct.absorvido_por IS NOT NULL THEN
        RAISE EXCEPTION 'O registro principal já foi mesclado em outro. Abra o registro que ficou.';
      END IF;
      IF sai_ct.absorvido_por IS NOT NULL THEN
        RAISE EXCEPTION 'Esse registro já foi mesclado em outro.';
      END IF;
      IF NOT fica_ct.ativo THEN
        RAISE EXCEPTION 'O registro principal está inativo. Escolha um registro ativo.';
      END IF;

      v_rd_fica := nullif(btrim(coalesce(fica_ct.rd_contact_id, '')), '');
      v_rd_sai := nullif(btrim(coalesce(sai_ct.rd_contact_id, '')), '');
      v_rd_final := coalesce(v_rd_fica, v_rd_sai);
      IF v_rd_sai IS NOT NULL THEN
        UPDATE contacts SET rd_contact_id = NULL WHERE id = sai_id;
      END IF;

      UPDATE contacts SET
        email = public.mescla_texto(fica_ct.email, sai_ct.email),
        telefone = public.mescla_texto(fica_ct.telefone, sai_ct.telefone),
        cargo = public.mescla_texto(fica_ct.cargo, sai_ct.cargo),
        departamento = public.mescla_texto(fica_ct.departamento, sai_ct.departamento),
        cidade = public.mescla_texto(fica_ct.cidade, sai_ct.cidade),
        estado = public.mescla_texto(fica_ct.estado, sai_ct.estado),
        linkedin_url = public.mescla_texto(fica_ct.linkedin_url, sai_ct.linkedin_url),
        interesse = public.mescla_texto(fica_ct.interesse, sai_ct.interesse),
        dor_interesse = public.mescla_texto(fica_ct.dor_interesse, sai_ct.dor_interesse),
        fonte_original = public.mescla_texto(fica_ct.fonte_original, sai_ct.fonte_original),
        fonte_recente_original = public.mescla_texto(fica_ct.fonte_recente_original, sai_ct.fonte_recente_original),
        lifecycle = public.mescla_texto(fica_ct.lifecycle, sai_ct.lifecycle),
        owner_original = public.mescla_texto(fica_ct.owner_original, sai_ct.owner_original),
        sdr_original = public.mescla_texto(fica_ct.sdr_original, sai_ct.sdr_original),
        cs_owner_original = public.mescla_texto(fica_ct.cs_owner_original, sai_ct.cs_owner_original),
        hubspot_id = public.mescla_texto(fica_ct.hubspot_id, sai_ct.hubspot_id),
        company_id = coalesce(fica_ct.company_id, sai_ct.company_id),
        sdr_user_id = coalesce(fica_ct.sdr_user_id, sai_ct.sdr_user_id),
        emails = public.mescla_textos(fica_ct.emails, sai_ct.emails),
        phones = public.mescla_textos(fica_ct.phones, sai_ct.phones),
        modulos = public.mescla_textos(fica_ct.modulos, sai_ct.modulos),
        analista_pda = coalesce(fica_ct.analista_pda, false) OR coalesce(sai_ct.analista_pda, false),
        analista_certificado_em = coalesce(fica_ct.analista_certificado_em, sai_ct.analista_certificado_em),
        rd_contact_id = v_rd_final,
        updated_at = now()
      WHERE id = _fica;

      parte := public.mescla_reapontar_fks('public.contacts'::regclass, _fica, sai_id);
      movidos := movidos || parte;

      UPDATE contacts SET
        ativo = false,
        absorvido_por = _fica,
        arquivado_em = now(),
        rd_contact_id = NULL,
        updated_at = now()
      WHERE id = sai_id;

      UPDATE registros_mesclados SET fica_id = _fica
       WHERE entidade = 'contato' AND fica_id = sai_id;

      emp_fica := coalesce(fica_ct.company_id, sai_ct.company_id);
      emp_sai := sai_ct.company_id;
      v_texto_fica := format(
        '%s mesclou o %s "%s" neste registro em %s (horário de Brasília). O registro que ficou é "%s" (id %s). O registro arquivado é "%s" (id %s).',
        v_quem, v_rotulo, sai_ct.nome, v_quando, fica_ct.nome, _fica, sai_ct.nome, sai_id);
      v_texto_sai := format(
        'Este registro foi arquivado porque %s o mesclou em "%s" (id %s) em %s (horário de Brasília).',
        v_quem, fica_ct.nome, _fica, v_quando);
      IF emp_fica IS NOT NULL THEN
        INSERT INTO company_activities (company_id, author_id, tipo, descricao, occurred_at)
        VALUES (emp_fica, auth.uid(), 'mescla', v_texto_fica, now());
      END IF;
      IF emp_sai IS NOT NULL AND emp_sai IS DISTINCT FROM emp_fica THEN
        INSERT INTO company_activities (company_id, author_id, tipo, descricao, occurred_at)
        VALUES (emp_sai, auth.uid(), 'mescla', v_texto_sai, now());
      ELSIF emp_fica IS NOT NULL THEN
        INSERT INTO company_activities (company_id, author_id, tipo, descricao, occurred_at)
        VALUES (emp_fica, auth.uid(), 'mescla', v_texto_sai, now());
      END IF;

      INSERT INTO registros_mesclados (entidade, fica_id, sai_id, sai_nome, sai_rd_id, sai_dados, movidos, mesclado_por)
      VALUES ('contato', _fica, sai_id, sai_ct.nome, v_rd_sai, to_jsonb(sai_ct), parte, auth.uid());

    ELSE
      IF _fica < sai_id THEN
        SELECT * INTO fica_ng FROM deals WHERE id = _fica FOR UPDATE;
        SELECT * INTO sai_ng FROM deals WHERE id = sai_id FOR UPDATE;
      ELSE
        SELECT * INTO sai_ng FROM deals WHERE id = sai_id FOR UPDATE;
        SELECT * INTO fica_ng FROM deals WHERE id = _fica FOR UPDATE;
      END IF;
      IF fica_ng.id IS NULL OR sai_ng.id IS NULL THEN RAISE EXCEPTION 'Negócio não encontrado'; END IF;
      IF fica_ng.absorvido_por IS NOT NULL THEN
        RAISE EXCEPTION 'O registro principal já foi mesclado em outro. Abra o registro que ficou.';
      END IF;
      IF sai_ng.absorvido_por IS NOT NULL THEN
        RAISE EXCEPTION 'Esse registro já foi mesclado em outro.';
      END IF;

      v_rd_fica := nullif(btrim(coalesce(fica_ng.rd_deal_id, '')), '');
      v_rd_sai := nullif(btrim(coalesce(sai_ng.rd_deal_id, '')), '');
      v_rd_final := coalesce(v_rd_fica, v_rd_sai);
      IF v_rd_sai IS NOT NULL THEN
        UPDATE deals SET rd_deal_id = NULL WHERE id = sai_id;
      END IF;

      UPDATE deals SET
        amount = public.mescla_dinheiro(fica_ng.amount, sai_ng.amount),
        valor_liquido = public.mescla_dinheiro(fica_ng.valor_liquido, sai_ng.valor_liquido),
        valor_impostos = public.mescla_dinheiro(fica_ng.valor_impostos, sai_ng.valor_impostos),
        fonte = public.mescla_texto(fica_ng.fonte, sai_ng.fonte),
        fonte_original = public.mescla_texto(fica_ng.fonte_original, sai_ng.fonte_original),
        campanha = public.mescla_texto(fica_ng.campanha, sai_ng.campanha),
        tipo_venda = public.mescla_texto(fica_ng.tipo_venda, sai_ng.tipo_venda),
        categoria_venda = public.mescla_texto(fica_ng.categoria_venda, sai_ng.categoria_venda),
        temperatura = public.mescla_texto(fica_ng.temperatura, sai_ng.temperatura),
        produtos_texto = public.mescla_texto(fica_ng.produtos_texto, sai_ng.produtos_texto),
        proximo_passo = public.mescla_texto(fica_ng.proximo_passo, sai_ng.proximo_passo),
        observacao_adm = public.mescla_texto(fica_ng.observacao_adm, sai_ng.observacao_adm),
        motivo_venda = public.mescla_texto(fica_ng.motivo_venda, sai_ng.motivo_venda),
        lost_reason = public.mescla_texto(fica_ng.lost_reason, sai_ng.lost_reason),
        lost_note = public.mescla_texto(fica_ng.lost_note, sai_ng.lost_note),
        forma_pagamento = public.mescla_texto(fica_ng.forma_pagamento, sai_ng.forma_pagamento),
        prazo_pagamento = public.mescla_texto(fica_ng.prazo_pagamento, sai_ng.prazo_pagamento),
        cnpj_faturamento = public.mescla_texto(fica_ng.cnpj_faturamento, sai_ng.cnpj_faturamento),
        ordem_compra_numero = public.mescla_texto(fica_ng.ordem_compra_numero, sai_ng.ordem_compra_numero),
        oc_situacao = public.mescla_texto(fica_ng.oc_situacao, sai_ng.oc_situacao),
        trilha = public.mescla_texto(fica_ng.trilha, sai_ng.trilha),
        esteira = public.mescla_texto(fica_ng.esteira, sai_ng.esteira),
        status_reuniao = public.mescla_texto(fica_ng.status_reuniao, sai_ng.status_reuniao),
        owner_original = public.mescla_texto(fica_ng.owner_original, sai_ng.owner_original),
        contact_id = coalesce(fica_ng.contact_id, sai_ng.contact_id),
        executivo_user_id = coalesce(fica_ng.executivo_user_id, sai_ng.executivo_user_id),
        owner_user_id = coalesce(fica_ng.owner_user_id, sai_ng.owner_user_id),
        sdr_user_id = coalesce(fica_ng.sdr_user_id, sai_ng.sdr_user_id),
        devolutiva_user_id = coalesce(fica_ng.devolutiva_user_id, sai_ng.devolutiva_user_id),
        contato_faturamento_id = coalesce(fica_ng.contato_faturamento_id, sai_ng.contato_faturamento_id),
        pipeline_id = coalesce(fica_ng.pipeline_id, sai_ng.pipeline_id),
        stage_id = coalesce(fica_ng.stage_id, sai_ng.stage_id),
        parcelas = coalesce(fica_ng.parcelas, sai_ng.parcelas),
        vezes_congelado = public.mescla_dinheiro(fica_ng.vezes_congelado, sai_ng.vezes_congelado)::int,
        ca_valor_faturado = public.mescla_dinheiro(fica_ng.ca_valor_faturado, sai_ng.ca_valor_faturado),
        ca_nf_numeros = public.mescla_texto(fica_ng.ca_nf_numeros, sai_ng.ca_nf_numeros),
        ca_nf_status = public.mescla_texto(fica_ng.ca_nf_status, sai_ng.ca_nf_status),
        ca_situacao = public.mescla_texto(fica_ng.ca_situacao, sai_ng.ca_situacao),
        ca_venda_id = public.mescla_texto(fica_ng.ca_venda_id, sai_ng.ca_venda_id),
        ca_venda_numero = coalesce(fica_ng.ca_venda_numero, sai_ng.ca_venda_numero),
        reuniao_em = coalesce(fica_ng.reuniao_em, sai_ng.reuniao_em),
        proximo_passo_em = coalesce(fica_ng.proximo_passo_em, sai_ng.proximo_passo_em),
        agendado_em = coalesce(fica_ng.agendado_em, sai_ng.agendado_em),
        closed_at = coalesce(fica_ng.closed_at, sai_ng.closed_at),
        proposta_aceita_em = coalesce(fica_ng.proposta_aceita_em, sai_ng.proposta_aceita_em),
        ordem_compra_em = coalesce(fica_ng.ordem_compra_em, sai_ng.ordem_compra_em),
        contrato_assinado_em = coalesce(fica_ng.contrato_assinado_em, sai_ng.contrato_assinado_em),
        faturado_em = coalesce(fica_ng.faturado_em, sai_ng.faturado_em),
        devolutiva_em = coalesce(fica_ng.devolutiva_em, sai_ng.devolutiva_em),
        emissao_prevista_em = coalesce(fica_ng.emissao_prevista_em, sai_ng.emissao_prevista_em),
        cs_entregue_em = coalesce(fica_ng.cs_entregue_em, sai_ng.cs_entregue_em),
        adm_checked_at = coalesce(fica_ng.adm_checked_at, sai_ng.adm_checked_at),
        impostos_calculo = coalesce(fica_ng.impostos_calculo, sai_ng.impostos_calculo),
        congelado_ate = CASE WHEN fica_ng.congelado_ate IS NOT NULL THEN fica_ng.congelado_ate ELSE sai_ng.congelado_ate END,
        congelado_em = CASE WHEN fica_ng.congelado_ate IS NOT NULL THEN fica_ng.congelado_em ELSE sai_ng.congelado_em END,
        congelado_motivo = CASE WHEN fica_ng.congelado_ate IS NOT NULL THEN fica_ng.congelado_motivo ELSE sai_ng.congelado_motivo END,
        congelado_por = CASE WHEN fica_ng.congelado_ate IS NOT NULL THEN fica_ng.congelado_por ELSE sai_ng.congelado_por END,
        rd_deal_id = v_rd_final,
        updated_at = now()
      WHERE id = _fica;

      parte := public.mescla_reapontar_fks('public.deals'::regclass, _fica, sai_id);
      movidos := movidos || parte;

      UPDATE deals SET
        absorvido_por = _fica,
        arquivado_em = now(),
        rd_deal_id = NULL,
        proximo_passo = NULL,
        proximo_passo_em = NULL,
        reuniao_em = NULL,
        updated_at = now()
      WHERE id = sai_id;

      UPDATE registros_mesclados SET fica_id = _fica
       WHERE entidade = 'negocio' AND fica_id = sai_id;

      v_texto_fica := format(
        '%s mesclou o %s "%s" neste registro em %s (horário de Brasília). O registro que ficou é "%s" (id %s). O registro arquivado é "%s" (id %s).',
        v_quem, v_rotulo, sai_ng.nome, v_quando, fica_ng.nome, _fica, sai_ng.nome, sai_id);
      v_texto_sai := format(
        'Este registro foi arquivado porque %s o mesclou em "%s" (id %s) em %s (horário de Brasília).',
        v_quem, fica_ng.nome, _fica, v_quando);
      INSERT INTO deal_activities (deal_id, author_id, tipo, descricao, occurred_at)
      VALUES
        (_fica, auth.uid(), 'mescla', v_texto_fica, now()),
        (sai_id, auth.uid(), 'mescla', v_texto_sai, now());

      INSERT INTO registros_mesclados (entidade, fica_id, sai_id, sai_nome, sai_rd_id, sai_dados, movidos, mesclado_por)
      VALUES ('negocio', _fica, sai_id, sai_ng.nome, v_rd_sai, to_jsonb(sai_ng), parte, auth.uid());
    END IF;
  END LOOP;

  IF _entidade = 'empresa' THEN
    PERFORM public.juntar_fichas_da_empresa(_fica);
  END IF;

  RETURN jsonb_build_object('entidade', _entidade, 'fica', _fica, 'sais', to_jsonb(_sais), 'movidos', movidos);
END $$;
REVOKE ALL ON FUNCTION public.mesclar_registros(text, uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mesclar_registros(text, uuid, uuid[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.mescla_texto(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.mescla_dinheiro(numeric, numeric) FROM public, anon;
REVOKE ALL ON FUNCTION public.mescla_textos(text[], text[]) FROM public, anon;

NOTIFY pgrst, 'reload schema';
