-- Rollback da previsão de vendas (20261206120000_previsao_de_vendas.sql).
-- Não rode isto junto com a migration. Apaga o ajuste, a data prevista e
-- devolve a edição de meta só para a gestão.

DROP POLICY IF EXISTS "previsao_ajustes_read" ON public.previsao_ajustes;
DROP POLICY IF EXISTS "previsao_ajustes_write" ON public.previsao_ajustes;
DROP TABLE IF EXISTS public.previsao_ajustes;

DROP FUNCTION IF EXISTS public.definir_probabilidade_da_etapa(uuid, integer);

DROP POLICY IF EXISTS "commercial_goals_write" ON public.commercial_goals;
CREATE POLICY "commercial_goals_write" ON public.commercial_goals
  FOR ALL TO authenticated
  USING (public.is_manager(auth.uid()))
  WITH CHECK (public.is_manager(auth.uid()));

DROP FUNCTION IF EXISTS public.pode_ajustar_previsao(uuid);
DROP FUNCTION IF EXISTS public.previsao_data_segura(text);

DROP INDEX IF EXISTS public.deals_previsao_fechamento_idx;
ALTER TABLE public.deals DROP COLUMN IF EXISTS previsao_fechamento;

-- Tira previsao_fechamento da lista de campos marcados como edição manual.
DO $do$ DECLARE f text; BEGIN
  f := pg_get_functiondef('public.deals_marca_edicao_manual'::regproc);
  IF position('''previsao_fechamento''' in f) > 0 THEN
    f := replace(f, ',''previsao_fechamento''', '');
    EXECUTE f;
  END IF;
END $do$;
