CREATE OR REPLACE FUNCTION public.cs_stage_from_contract(_start date, _renewal date DEFAULT NULL::date)
 RETURNS public.cs_journey_stage
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH b AS (
    SELECT CASE
      WHEN _renewal IS NOT NULL THEN (_renewal - INTERVAL '12 months')::date
      ELSE _start
    END AS ini
  )
  SELECT CASE
    WHEN (SELECT ini FROM b) IS NULL THEN NULL
    WHEN (CURRENT_DATE - (SELECT ini FROM b)) < 61 THEN 'onboarding'::public.cs_journey_stage
    WHEN (CURRENT_DATE - (SELECT ini FROM b)) < 305 THEN 'ativacao'::public.cs_journey_stage
    ELSE 'renovacao'::public.cs_journey_stage
  END
$function$;

UPDATE public.cs_clients
SET journey_stage = public.cs_stage_from_contract(data_inicio_contrato, data_renovacao),
    stage_entered_at = now(),
    updated_at = now()
WHERE ativo
  AND mesclado_em IS NULL
  AND data_renovacao IS NOT NULL
  AND journey_stage IS DISTINCT FROM public.cs_stage_from_contract(data_inicio_contrato, data_renovacao);