ALTER TABLE public.commercial_goals ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.commercial_goals DROP CONSTRAINT commercial_goals_escopo_check;
ALTER TABLE public.commercial_goals ADD CONSTRAINT commercial_goals_escopo_check CHECK (escopo = ANY (ARRAY['novos','carteira','ambos','empresas','consultorias','sicredi','novos_time']));
ALTER TABLE public.commercial_goals ADD CONSTRAINT commercial_goals_dono_check CHECK ((user_id IS NULL) = (escopo = 'novos_time'));
CREATE UNIQUE INDEX commercial_goals_geral_uk ON public.commercial_goals (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), periodo, escopo) WHERE pipeline_id IS NULL;
ALTER TABLE public.comissao_fechamentos ADD COLUMN metas jsonb;
ALTER TABLE public.comissao_linhas ADD COLUMN escopo text;