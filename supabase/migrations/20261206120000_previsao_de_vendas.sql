-- Previsão de vendas ponderada.
--
-- O funil já tem probabilidade por etapa (pipeline_stages.probabilidade).
-- Faltava o mês em que o negócio deve fechar e o ajuste que a gestão faz
-- em cima do número ponderado. A meta continua em commercial_goals e em
-- app_settings.comercial.meta_faturamento_mensal.
--
-- Quem ajusta e edita meta: gestão, super_admin (is_manager) ou o time
-- Administrativo (user_teams.team = 'administrativo'). O executivo lê o
-- próprio ajuste. Rollback: supabase/rollbacks/20261206120000_previsao_de_vendas.sql

-- ---------------------------------------------------------------------------
-- 1. Data prevista de fechamento no negócio
-- ---------------------------------------------------------------------------
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS previsao_fechamento date;

COMMENT ON COLUMN public.deals.previsao_fechamento IS
  'Dia em que o negócio aberto deve fechar. A previsão de vendas agrupa por mês.';

CREATE INDEX IF NOT EXISTS deals_previsao_fechamento_idx
  ON public.deals (previsao_fechamento)
  WHERE status = 'open' AND previsao_fechamento IS NOT NULL;

-- Edição no Compass não é sobrescrita se um dia o RD passar a gravar a coluna.
DO $do$ DECLARE f text; BEGIN
  f := pg_get_functiondef('public.deals_marca_edicao_manual'::regproc);
  IF position('''previsao_fechamento''' in f) = 0 THEN
    IF position('''categoria_venda'',''trilha''' in f) > 0 THEN
      f := replace(f, '''categoria_venda'',''trilha''',
                      '''categoria_venda'',''trilha'',''previsao_fechamento''');
    ELSE
      f := replace(f, '''tipo_venda'',''trilha''',
                      '''tipo_venda'',''trilha'',''previsao_fechamento''');
    END IF;
    EXECUTE f;
  END IF;
END $do$;

-- O RD guarda a data prevista em prediction_date. Se o espelho não tiver o
-- campo, nada muda. O gatilho de updated_at fica desligado para o kanban
-- não reordenar a carteira inteira.
CREATE OR REPLACE FUNCTION public.previsao_data_segura(t text)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF t IS NULL OR t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN
    RETURN NULL;
  END IF;
  RETURN left(t, 10)::date;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

ALTER TABLE public.deals DISABLE TRIGGER deals_touch;
UPDATE public.deals d
   SET previsao_fechamento = public.previsao_data_segura(r.raw->>'prediction_date')
  FROM public.rd_deals r
 WHERE d.rd_deal_id = r.rd_id
   AND d.previsao_fechamento IS NULL
   AND public.previsao_data_segura(r.raw->>'prediction_date') IS NOT NULL;
ALTER TABLE public.deals ENABLE TRIGGER deals_touch;

DROP FUNCTION public.previsao_data_segura(text);

-- ---------------------------------------------------------------------------
-- 2. Quem pode ajustar a previsão e a meta
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pode_ajustar_previsao(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_manager(_user_id)
    OR EXISTS (
      SELECT 1
        FROM public.user_teams ut
       WHERE ut.user_id = _user_id
         AND ut.team = 'administrativo'
    );
$$;
REVOKE ALL ON FUNCTION public.pode_ajustar_previsao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_ajustar_previsao(uuid) TO authenticated, service_role;

-- A meta da pessoa passa a ser editável por quem ajusta a previsão, não só
-- pela gestão. A leitura continua aberta.
DROP POLICY IF EXISTS "commercial_goals_write" ON public.commercial_goals;
CREATE POLICY "commercial_goals_write" ON public.commercial_goals
  FOR ALL TO authenticated
  USING (public.pode_ajustar_previsao(auth.uid()))
  WITH CHECK (public.pode_ajustar_previsao(auth.uid()));

-- Probabilidade da etapa: a coluna já existe. Esta função só muda esse
-- número, e só em etapa aberta.
CREATE OR REPLACE FUNCTION public.definir_probabilidade_da_etapa(_stage uuid, _pct integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.pode_ajustar_previsao(auth.uid()) THEN
    RAISE EXCEPTION 'Sem permissão para mudar a probabilidade da etapa';
  END IF;
  IF _pct IS NULL OR _pct < 0 OR _pct > 100 THEN
    RAISE EXCEPTION 'A probabilidade fica entre 0 e 100';
  END IF;
  UPDATE public.pipeline_stages
     SET probabilidade = _pct
   WHERE id = _stage
     AND kind = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Etapa aberta não encontrada';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.definir_probabilidade_da_etapa(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_probabilidade_da_etapa(uuid, integer) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Ajuste do gestor
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.previsao_ajustes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- primeiro dia do mês
  periodo date NOT NULL,
  -- vazio = ajuste da visão geral daquele mês; preenchido = daquela pessoa
  executivo_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  valor numeric(14,2) NOT NULL DEFAULT 0,
  ajustado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ajustado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.previsao_ajustes IS
  'Ajuste manual da previsão. Soma (ou tira) do previsto do mês. valor pode ser negativo.';

CREATE UNIQUE INDEX IF NOT EXISTS previsao_ajustes_periodo_executivo_uidx
  ON public.previsao_ajustes (periodo, executivo_user_id) NULLS NOT DISTINCT;

CREATE INDEX IF NOT EXISTS previsao_ajustes_periodo_idx
  ON public.previsao_ajustes (periodo DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.previsao_ajustes TO authenticated;
GRANT ALL ON public.previsao_ajustes TO service_role;
ALTER TABLE public.previsao_ajustes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "previsao_ajustes_read" ON public.previsao_ajustes;
CREATE POLICY "previsao_ajustes_read" ON public.previsao_ajustes
  FOR SELECT TO authenticated
  USING (
    public.pode_ajustar_previsao(auth.uid())
    OR executivo_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "previsao_ajustes_write" ON public.previsao_ajustes;
CREATE POLICY "previsao_ajustes_write" ON public.previsao_ajustes
  FOR ALL TO authenticated
  USING (public.pode_ajustar_previsao(auth.uid()))
  WITH CHECK (public.pode_ajustar_previsao(auth.uid()));
