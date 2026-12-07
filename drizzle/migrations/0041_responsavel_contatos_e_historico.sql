-- Responsável do contato no Compass e histórico das trocas feitas na ficha.
-- Só acrescenta: coluna nova, tabela nova, função e políticas. Não apaga dado
-- e não reescreve linha existente. O rollback está na descrição do PR.

-- 1) Dono do contato. O nome que veio do RD continua em owner_original.
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS contacts_owner_user_id_idx ON public.contacts (owner_user_id);

-- Marca a troca feita por uma pessoa como manual, para a releitura do RD
-- (applyWithProvenance) não devolver o dono antigo. A service role (sync) passa
-- com auth.uid() nulo e não marca nada.
CREATE OR REPLACE FUNCTION public.contacts_marca_dono_manual()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  prov jsonb := coalesce(NEW.provenance, '{}'::jsonb);
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    prov := prov || jsonb_build_object('owner_user_id', 'manual');
  END IF;
  IF NEW.sdr_user_id IS DISTINCT FROM OLD.sdr_user_id THEN
    prov := prov || jsonb_build_object('sdr_user_id', 'manual');
  END IF;
  NEW.provenance := prov;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS contacts_marca_dono_manual ON public.contacts;
CREATE TRIGGER contacts_marca_dono_manual
  BEFORE UPDATE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.contacts_marca_dono_manual();

-- 2) Histórico. Append-only: quem está no time lê; quem troca insere a própria linha.
CREATE TABLE IF NOT EXISTS public.historico_responsaveis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade text NOT NULL,
  entity_id text NOT NULL,
  field text NOT NULL,
  from_user uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  to_user uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  changed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  motivo text,
  CONSTRAINT historico_responsaveis_entidade_chk CHECK (
    entidade IN ('negocio', 'empresa', 'contato', 'lead', 'cliente')
  ),
  CONSTRAINT historico_responsaveis_field_chk CHECK (char_length(field) BETWEEN 1 AND 80),
  CONSTRAINT historico_responsaveis_motivo_chk CHECK (motivo IS NULL OR char_length(motivo) <= 500)
);

CREATE INDEX IF NOT EXISTS historico_responsaveis_entidade_idx
  ON public.historico_responsaveis (entidade, entity_id, changed_at DESC);

REVOKE ALL ON public.historico_responsaveis FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.historico_responsaveis TO authenticated;
GRANT ALL ON public.historico_responsaveis TO service_role;

ALTER TABLE public.historico_responsaveis ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS historico_responsaveis_select ON public.historico_responsaveis;
CREATE POLICY historico_responsaveis_select ON public.historico_responsaveis
  FOR SELECT TO authenticated
  USING (public.pode_ver_empresas(auth.uid()));

DROP POLICY IF EXISTS historico_responsaveis_insert ON public.historico_responsaveis;
CREATE POLICY historico_responsaveis_insert ON public.historico_responsaveis
  FOR INSERT TO authenticated
  WITH CHECK (
    changed_by = auth.uid()
    AND public.pode_ver_empresas(auth.uid())
  );
-- Sem política de update/delete: o histórico não se edita.

-- 3) Troca em lote. Roda com o acesso de quem chamou (RLS da tabela de origem).
-- Nunca grava owner_original / sdr_original / rd_owner. Marca provenance.<campo>
-- = 'manual' onde a tabela tem provenance (lead não tem).
CREATE OR REPLACE FUNCTION public.trocar_responsavel(
  _entidade text,
  _ids text[],
  _campo text,
  _destino uuid,
  _motivo text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
DECLARE
  n integer := 0;
  motivo text := NULLIF(btrim(coalesce(_motivo, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'é preciso estar autenticado';
  END IF;
  IF NOT public.pode_ver_empresas(auth.uid()) THEN
    RAISE EXCEPTION 'sem acesso';
  END IF;
  IF motivo IS NOT NULL AND char_length(motivo) > 500 THEN
    RAISE EXCEPTION 'motivo longo demais';
  END IF;
  IF coalesce(array_length(_ids, 1), 0) = 0 THEN
    RETURN 0;
  END IF;
  IF array_length(_ids, 1) > 200 THEN
    RAISE EXCEPTION 'no máximo 200 registros por vez';
  END IF;
  IF _destino IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _destino) THEN
    RAISE EXCEPTION 'usuário não encontrado';
  END IF;

  IF _entidade = 'negocio' AND _campo IN ('owner_user_id', 'executivo_user_id', 'sdr_user_id') THEN
    WITH antes AS (
      SELECT d.id,
        CASE _campo
          WHEN 'owner_user_id' THEN d.owner_user_id
          WHEN 'executivo_user_id' THEN d.executivo_user_id
          ELSE d.sdr_user_id
        END AS de
      FROM public.deals d
      WHERE d.id = ANY (SELECT x::uuid FROM unnest(_ids) AS t(x))
        AND CASE _campo
          WHEN 'owner_user_id' THEN d.owner_user_id
          WHEN 'executivo_user_id' THEN d.executivo_user_id
          ELSE d.sdr_user_id
        END IS DISTINCT FROM _destino
    ),
    upd AS (
      UPDATE public.deals d SET
        owner_user_id = CASE WHEN _campo = 'owner_user_id' THEN _destino ELSE d.owner_user_id END,
        executivo_user_id = CASE WHEN _campo = 'executivo_user_id' THEN _destino ELSE d.executivo_user_id END,
        sdr_user_id = CASE WHEN _campo = 'sdr_user_id' THEN _destino ELSE d.sdr_user_id END,
        provenance = coalesce(d.provenance, '{}'::jsonb) || jsonb_build_object(_campo, 'manual'),
        updated_at = now()
      FROM antes a
      WHERE d.id = a.id
      RETURNING d.id
    )
    INSERT INTO public.historico_responsaveis (entidade, entity_id, field, from_user, to_user, changed_by, motivo)
    SELECT 'negocio', a.id::text, _campo, a.de, _destino, auth.uid(), motivo
    FROM antes a
    JOIN upd u ON u.id = a.id;
    GET DIAGNOSTICS n = ROW_COUNT;

  ELSIF _entidade = 'empresa' AND _campo IN ('owner_user_id', 'sdr_user_id') THEN
    WITH antes AS (
      SELECT c.id,
        CASE _campo WHEN 'owner_user_id' THEN c.owner_user_id ELSE c.sdr_user_id END AS de
      FROM public.companies c
      WHERE c.id = ANY (SELECT x::uuid FROM unnest(_ids) AS t(x))
        AND CASE _campo WHEN 'owner_user_id' THEN c.owner_user_id ELSE c.sdr_user_id END
            IS DISTINCT FROM _destino
    ),
    upd AS (
      UPDATE public.companies c SET
        owner_user_id = CASE WHEN _campo = 'owner_user_id' THEN _destino ELSE c.owner_user_id END,
        sdr_user_id = CASE WHEN _campo = 'sdr_user_id' THEN _destino ELSE c.sdr_user_id END,
        provenance = coalesce(c.provenance, '{}'::jsonb) || jsonb_build_object(_campo, 'manual'),
        updated_at = now()
      FROM antes a
      WHERE c.id = a.id
      RETURNING c.id
    )
    INSERT INTO public.historico_responsaveis (entidade, entity_id, field, from_user, to_user, changed_by, motivo)
    SELECT 'empresa', a.id::text, _campo, a.de, _destino, auth.uid(), motivo
    FROM antes a
    JOIN upd u ON u.id = a.id;
    GET DIAGNOSTICS n = ROW_COUNT;

  ELSIF _entidade = 'contato' AND _campo IN ('owner_user_id', 'sdr_user_id') THEN
    WITH antes AS (
      SELECT c.id,
        CASE _campo WHEN 'owner_user_id' THEN c.owner_user_id ELSE c.sdr_user_id END AS de
      FROM public.contacts c
      WHERE c.id = ANY (SELECT x::uuid FROM unnest(_ids) AS t(x))
        AND CASE _campo WHEN 'owner_user_id' THEN c.owner_user_id ELSE c.sdr_user_id END
            IS DISTINCT FROM _destino
    ),
    upd AS (
      UPDATE public.contacts c SET
        owner_user_id = CASE WHEN _campo = 'owner_user_id' THEN _destino ELSE c.owner_user_id END,
        sdr_user_id = CASE WHEN _campo = 'sdr_user_id' THEN _destino ELSE c.sdr_user_id END,
        provenance = coalesce(c.provenance, '{}'::jsonb) || jsonb_build_object(_campo, 'manual'),
        updated_at = now()
      FROM antes a
      WHERE c.id = a.id
      RETURNING c.id
    )
    INSERT INTO public.historico_responsaveis (entidade, entity_id, field, from_user, to_user, changed_by, motivo)
    SELECT 'contato', a.id::text, _campo, a.de, _destino, auth.uid(), motivo
    FROM antes a
    JOIN upd u ON u.id = a.id;
    GET DIAGNOSTICS n = ROW_COUNT;

  ELSIF _entidade = 'lead' AND _campo IN ('assigned_to', 'executivo_id') THEN
    WITH antes AS (
      SELECT l.id,
        CASE _campo WHEN 'assigned_to' THEN l.assigned_to ELSE l.executivo_id END AS de
      FROM public.leads l
      WHERE l.id = ANY (SELECT x::uuid FROM unnest(_ids) AS t(x))
        AND CASE _campo WHEN 'assigned_to' THEN l.assigned_to ELSE l.executivo_id END
            IS DISTINCT FROM _destino
    ),
    upd AS (
      UPDATE public.leads l SET
        assigned_to = CASE WHEN _campo = 'assigned_to' THEN _destino ELSE l.assigned_to END,
        executivo_id = CASE WHEN _campo = 'executivo_id' THEN _destino ELSE l.executivo_id END,
        updated_at = now()
      FROM antes a
      WHERE l.id = a.id
      RETURNING l.id
    )
    INSERT INTO public.historico_responsaveis (entidade, entity_id, field, from_user, to_user, changed_by, motivo)
    SELECT 'lead', a.id::text, _campo, a.de, _destino, auth.uid(), motivo
    FROM antes a
    JOIN upd u ON u.id = a.id;
    GET DIAGNOSTICS n = ROW_COUNT;

  ELSIF _entidade = 'cliente' AND _campo IN ('cs_responsavel_id', 'comercial_responsavel_id') THEN
    WITH antes AS (
      SELECT c.client_uid,
        CASE _campo
          WHEN 'cs_responsavel_id' THEN c.cs_responsavel_id
          ELSE c.comercial_responsavel_id
        END AS de
      FROM public.cs_clients c
      WHERE c.client_uid = ANY (_ids)
        AND CASE _campo
          WHEN 'cs_responsavel_id' THEN c.cs_responsavel_id
          ELSE c.comercial_responsavel_id
        END IS DISTINCT FROM _destino
    ),
    upd AS (
      UPDATE public.cs_clients c SET
        cs_responsavel_id = CASE WHEN _campo = 'cs_responsavel_id' THEN _destino ELSE c.cs_responsavel_id END,
        comercial_responsavel_id = CASE WHEN _campo = 'comercial_responsavel_id' THEN _destino ELSE c.comercial_responsavel_id END,
        provenance = coalesce(c.provenance, '{}'::jsonb) || jsonb_build_object(_campo, 'manual'),
        updated_at = now()
      FROM antes a
      WHERE c.client_uid = a.client_uid
      RETURNING c.client_uid
    )
    INSERT INTO public.historico_responsaveis (entidade, entity_id, field, from_user, to_user, changed_by, motivo)
    SELECT 'cliente', a.client_uid, _campo, a.de, _destino, auth.uid(), motivo
    FROM antes a
    JOIN upd u ON u.client_uid = a.client_uid;
    GET DIAGNOSTICS n = ROW_COUNT;

  ELSE
    RAISE EXCEPTION 'entidade ou campo inválido';
  END IF;

  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.trocar_responsavel(text, text[], text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trocar_responsavel(text, text[], text, uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
