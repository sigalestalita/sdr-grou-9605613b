ALTER TABLE public.companies
  ADD COLUMN lifecycle_manual text NULL CHECK (lifecycle_manual IS NULL OR lifecycle_manual IN ('lead','oportunidade','cliente','inativo')),
  ADD COLUMN lifecycle_manual_por uuid NULL,
  ADD COLUMN lifecycle_manual_em timestamptz NULL,
  ADD COLUMN lifecycle_manual_motivo text NULL;

CREATE OR REPLACE FUNCTION public.recalcular_ciclo_de_vida(_company uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  UPDATE public.companies c
     SET lifecycle = x.ciclo
    FROM (SELECT id, COALESCE(lifecycle_manual, public.ciclo_de_vida_calculado(id)) AS ciclo
            FROM public.companies
           WHERE _company IS NULL OR id = _company) x
   WHERE c.id = x.id AND c.lifecycle IS DISTINCT FROM x.ciclo;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.definir_ciclo_de_vida(_company uuid, _ciclo text, _motivo text DEFAULT NULL)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE _m text := nullif(trim(_motivo),''); _res text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Faça login'; END IF;
  IF _ciclo IS NOT NULL AND _ciclo NOT IN ('lead','oportunidade','cliente','inativo') THEN
    RAISE EXCEPTION 'Ciclo de vida inválido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = _company) THEN
    RAISE EXCEPTION 'Empresa não encontrada';
  END IF;
  UPDATE public.companies SET
    lifecycle_manual = _ciclo,
    lifecycle_manual_por = CASE WHEN _ciclo IS NULL THEN NULL ELSE auth.uid() END,
    lifecycle_manual_em = CASE WHEN _ciclo IS NULL THEN NULL ELSE now() END,
    lifecycle_manual_motivo = CASE WHEN _ciclo IS NULL THEN NULL ELSE _m END
  WHERE id = _company;
  PERFORM public.recalcular_ciclo_de_vida(_company);
  SELECT lifecycle INTO _res FROM public.companies WHERE id = _company;
  INSERT INTO public.company_activities (company_id, tipo, descricao, occurred_at, author_id)
  VALUES (_company, 'ciclo_de_vida',
    CASE WHEN _ciclo IS NULL THEN 'Ciclo de vida voltou para o automático (' || coalesce(_res,'sem valor') || ')'
         ELSE 'Ciclo de vida alterado à mão para ' || _ciclo || coalesce(': ' || _m, '') END,
    now(), auth.uid());
  RETURN _res;
END $function$;

REVOKE EXECUTE ON FUNCTION public.definir_ciclo_de_vida(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_ciclo_de_vida(uuid, text, text) TO authenticated, service_role;

COMMENT ON COLUMN public.companies.lifecycle IS 'Calculado por recalcular_ciclo_de_vida: lead | oportunidade | cliente | inativo (licença PDA vencida), a menos que lifecycle_manual esteja preenchido (ajuste manual via definir_ciclo_de_vida). Não editar à mão.';