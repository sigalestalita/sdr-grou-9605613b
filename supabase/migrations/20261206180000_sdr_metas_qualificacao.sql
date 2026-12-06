-- Metas da SDR e temperatura da reunião que ela marcou.
--
-- A meta de agendas marcadas e de agendas qualificadas é da SDR (a Lisiane),
-- não do faturamento do executivo em commercial_goals. O padrão vale todo mês;
-- uma linha com periodo (dia 1) é a exceção daquele mês e vence o padrão.
--
-- A temperatura é da reunião do lead. Realizada exige uma temperatura da lista.
-- Quais temperaturas contam como qualificada fica em sdr_temperaturas.qualifica.
--
-- Semente (só roda se a pessoa existir): Lisiane, 35 marcadas e 30 qualificadas.
-- Mariana Borges não recebe linha: consultoria, sem meta.
--
-- Não aplicar junto com o rollback.

-- ---------------------------------------------------------------------------
-- 1. Temperaturas
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sdr_temperaturas (
  slug text PRIMARY KEY,
  rotulo text NOT NULL,
  ordem integer NOT NULL DEFAULT 0,
  qualifica boolean NOT NULL DEFAULT false,
  ativa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.sdr_temperaturas IS
  'Temperaturas que o executivo dá à reunião marcada pela SDR. qualifica = entra na meta de agendas qualificadas.';

INSERT INTO public.sdr_temperaturas (slug, rotulo, ordem, qualifica) VALUES
  ('muito_quente', 'Muito quente', 1, true),
  ('quente', 'Quente', 2, true),
  ('morno', 'Morno', 3, true),
  ('frio', 'Frio', 4, false),
  ('congelado', 'Congelado', 5, false)
ON CONFLICT (slug) DO NOTHING;

GRANT SELECT ON public.sdr_temperaturas TO authenticated;
GRANT ALL ON public.sdr_temperaturas TO service_role;
ALTER TABLE public.sdr_temperaturas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sdr_temperaturas_read" ON public.sdr_temperaturas;
CREATE POLICY "sdr_temperaturas_read" ON public.sdr_temperaturas
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "sdr_temperaturas_write" ON public.sdr_temperaturas;
CREATE POLICY "sdr_temperaturas_write" ON public.sdr_temperaturas
  FOR ALL TO authenticated
  USING (public.is_manager(auth.uid()))
  WITH CHECK (public.is_manager(auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Metas da SDR
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sdr_metas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- NULL = padrão de todo mês sem exceção. Senão, o dia 1 do mês.
  periodo date,
  meta_agendas integer CHECK (meta_agendas IS NULL OR meta_agendas > 0),
  meta_qualificadas integer CHECK (meta_qualificadas IS NULL OR meta_qualificadas > 0),
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT sdr_metas_mes CHECK (
    periodo IS NULL OR periodo = date_trunc('month', periodo)::date
  ),
  CONSTRAINT sdr_metas_user_periodo_uk UNIQUE NULLS NOT DISTINCT (user_id, periodo)
);

COMMENT ON TABLE public.sdr_metas IS
  'Meta de agendas marcadas e qualificadas por SDR. periodo NULL é o padrão; um mês específico vence o padrão.';
COMMENT ON COLUMN public.sdr_metas.meta_agendas IS
  'Agendas marcadas no mês. NULL = sem essa meta.';
COMMENT ON COLUMN public.sdr_metas.meta_qualificadas IS
  'Agendas qualificadas no mês (reunião realizada com temperatura que qualifica). NULL = sem essa meta.';

CREATE INDEX IF NOT EXISTS sdr_metas_user_idx ON public.sdr_metas (user_id);

GRANT SELECT ON public.sdr_metas TO authenticated;
GRANT ALL ON public.sdr_metas TO service_role;
ALTER TABLE public.sdr_metas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sdr_metas_read" ON public.sdr_metas;
CREATE POLICY "sdr_metas_read" ON public.sdr_metas
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "sdr_metas_write" ON public.sdr_metas;
CREATE POLICY "sdr_metas_write" ON public.sdr_metas
  FOR ALL TO authenticated
  USING (public.is_manager(auth.uid()))
  WITH CHECK (public.is_manager(auth.uid()));

-- Semente: Lisiane Baudini, padrão do mês. Mariana Borges de propósito sem linha.
INSERT INTO public.sdr_metas (user_id, periodo, meta_agendas, meta_qualificadas, observacao)
SELECT
  '96c713e5-af8f-48fd-b536-59c2e1879f73'::uuid,
  NULL,
  35,
  30,
  'Padrão da Lisiane: empresas do marketing. 35 agendas marcadas e 30 qualificadas por mês.'
WHERE EXISTS (
  SELECT 1 FROM auth.users WHERE id = '96c713e5-af8f-48fd-b536-59c2e1879f73'
)
AND NOT EXISTS (
  SELECT 1 FROM public.sdr_metas
  WHERE user_id = '96c713e5-af8f-48fd-b536-59c2e1879f73' AND periodo IS NULL
);

-- ---------------------------------------------------------------------------
-- 3. Resultado da reunião no lead
-- ---------------------------------------------------------------------------
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS meeting_resultado text,
  ADD COLUMN IF NOT EXISTS meeting_temperatura text,
  ADD COLUMN IF NOT EXISTS meeting_realizada_em timestamptz,
  ADD COLUMN IF NOT EXISTS meeting_qualificada_por uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_meeting_resultado_chk
    CHECK (meeting_resultado IS NULL OR meeting_resultado IN ('realizada', 'no_show', 'cancelada'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_meeting_temperatura_se_realizada
    CHECK (meeting_resultado IS DISTINCT FROM 'realizada' OR meeting_temperatura IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_meeting_temperatura_fk
    FOREIGN KEY (meeting_temperatura) REFERENCES public.sdr_temperaturas (slug);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.leads.meeting_resultado IS
  'O que o executivo registrou da reunião marcada pela SDR: realizada, no_show ou cancelada.';
COMMENT ON COLUMN public.leads.meeting_temperatura IS
  'Temperatura dada pelo executivo quando a reunião foi realizada. Slug de sdr_temperaturas.';

CREATE INDEX IF NOT EXISTS leads_meeting_booked_sdr_idx
  ON public.leads (assigned_to, meeting_booked_at)
  WHERE meeting_booked_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_meeting_at_idx
  ON public.leads (meeting_at)
  WHERE meeting_at IS NOT NULL;

-- Remarcar apaga o resultado da reunião anterior, salvo se esta mesma
-- gravação já está registrando o resultado novo.
CREATE OR REPLACE FUNCTION public.leads_stamp_meeting_booked()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.meeting_at IS NOT NULL AND NEW.meeting_at IS DISTINCT FROM OLD.meeting_at THEN
    NEW.meeting_booked_at := now();
    IF NEW.meeting_resultado IS NOT DISTINCT FROM OLD.meeting_resultado
       AND NEW.meeting_temperatura IS NOT DISTINCT FROM OLD.meeting_temperatura THEN
      NEW.meeting_resultado := NULL;
      NEW.meeting_temperatura := NULL;
      NEW.meeting_realizada_em := NULL;
      NEW.meeting_qualificada_por := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Quem pode gravar o resultado. Service role (auth.uid nulo) passa, para
-- manutenção. A tela usa a sessão da pessoa, então o gatilho vale.
CREATE OR REPLACE FUNCTION public.leads_guarda_qualificacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.meeting_resultado IS NOT DISTINCT FROM OLD.meeting_resultado
     AND NEW.meeting_temperatura IS NOT DISTINCT FROM OLD.meeting_temperatura
     AND NEW.meeting_realizada_em IS NOT DISTINCT FROM OLD.meeting_realizada_em
     AND NEW.meeting_qualificada_por IS NOT DISTINCT FROM OLD.meeting_qualificada_por
  THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL OR public.is_manager(auth.uid()) THEN
    IF NEW.meeting_resultado = 'realizada' AND (
         NEW.meeting_temperatura IS NULL
         OR NOT EXISTS (
           SELECT 1 FROM public.sdr_temperaturas t
           WHERE t.slug = NEW.meeting_temperatura AND t.ativa
         )
       ) THEN
      RAISE EXCEPTION 'Escolha a temperatura da reunião';
    END IF;
    IF NEW.meeting_resultado IS DISTINCT FROM 'realizada' THEN
      NEW.meeting_temperatura := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.meeting_resultado = 'realizada' THEN
    IF NEW.executivo_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Só o executivo da reunião qualifica a temperatura';
    END IF;
    IF NEW.meeting_temperatura IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.sdr_temperaturas t
      WHERE t.slug = NEW.meeting_temperatura AND t.ativa
    ) THEN
      RAISE EXCEPTION 'Escolha a temperatura da reunião';
    END IF;
  ELSIF NEW.meeting_resultado IN ('no_show', 'cancelada') THEN
    IF auth.uid() IS DISTINCT FROM NEW.executivo_id
       AND auth.uid() IS DISTINCT FROM NEW.assigned_to THEN
      RAISE EXCEPTION 'Só o executivo, a SDR ou a gestão registram o resultado';
    END IF;
    NEW.meeting_temperatura := NULL;
  ELSIF NEW.meeting_resultado IS NULL THEN
    IF auth.uid() IS DISTINCT FROM COALESCE(NEW.executivo_id, OLD.executivo_id)
       AND auth.uid() IS DISTINCT FROM NEW.assigned_to THEN
      RAISE EXCEPTION 'Sem permissão para limpar o resultado da reunião';
    END IF;
    NEW.meeting_temperatura := NULL;
  ELSE
    RAISE EXCEPTION 'Resultado inválido';
  END IF;

  IF NEW.meeting_resultado IS NOT NULL AND NEW.meeting_qualificada_por IS NULL THEN
    NEW.meeting_qualificada_por := auth.uid();
  END IF;
  IF NEW.meeting_resultado IS NOT NULL AND NEW.meeting_realizada_em IS NULL THEN
    NEW.meeting_realizada_em := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS leads_guarda_qualificacao ON public.leads;
CREATE TRIGGER leads_guarda_qualificacao
  BEFORE UPDATE OF meeting_resultado, meeting_temperatura, meeting_realizada_em, meeting_qualificada_por
  ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.leads_guarda_qualificacao();

REVOKE ALL ON FUNCTION public.leads_guarda_qualificacao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leads_guarda_qualificacao() TO authenticated, service_role;
