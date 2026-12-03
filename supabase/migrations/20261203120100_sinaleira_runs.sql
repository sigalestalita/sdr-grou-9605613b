-- Rodadas do robô da Sinaleira PDA: progresso ao vivo, resumo final e histórico.
-- A escrita entra só pelo webhook (service role). CS e gestão leem.

CREATE TABLE IF NOT EXISTS public.sinaleira_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id text NOT NULL UNIQUE,
  data_rodada date NOT NULL,
  status text NOT NULL,
  etapa_atual text,
  progresso_pct integer NOT NULL DEFAULT 0,
  bases_coletadas integer NOT NULL DEFAULT 0,
  bases_total integer NOT NULL DEFAULT 0,
  contas_total integer NOT NULL DEFAULT 0,
  cores jsonb NOT NULL DEFAULT '{}'::jsonb,
  pendencias jsonb NOT NULL DEFAULT '[]'::jsonb,
  sheet_tab_name text,
  sheet_url text,
  sync_compass_status jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  error_message text,
  CONSTRAINT sinaleira_runs_status_chk CHECK (
    status IN ('coletando', 'planejando', 'publicando', 'sincronizando', 'concluida', 'erro')
  ),
  CONSTRAINT sinaleira_runs_progresso_chk CHECK (progresso_pct BETWEEN 0 AND 100),
  CONSTRAINT sinaleira_runs_bases_coletadas_chk CHECK (bases_coletadas >= 0),
  CONSTRAINT sinaleira_runs_bases_total_chk CHECK (bases_total >= 0),
  CONSTRAINT sinaleira_runs_contas_total_chk CHECK (contas_total >= 0),
  CONSTRAINT sinaleira_runs_cores_obj_chk CHECK (jsonb_typeof(cores) = 'object'),
  CONSTRAINT sinaleira_runs_pendencias_arr_chk CHECK (jsonb_typeof(pendencias) = 'array')
);

CREATE INDEX IF NOT EXISTS sinaleira_runs_data_idx
  ON public.sinaleira_runs (data_rodada DESC, started_at DESC);

REVOKE ALL ON public.sinaleira_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sinaleira_runs TO authenticated;
GRANT ALL ON public.sinaleira_runs TO service_role;

ALTER TABLE public.sinaleira_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sinaleira_runs_select ON public.sinaleira_runs;
CREATE POLICY sinaleira_runs_select ON public.sinaleira_runs
  FOR SELECT TO authenticated
  USING (public.can_access_module(auth.uid(), 'cs'));
-- Sem política de insert/update/delete: o webhook grava com a service role.
