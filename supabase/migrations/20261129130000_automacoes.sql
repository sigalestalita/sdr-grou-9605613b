-- Automações do Compass ("quando X, se Y, faça Z"). Só a gestão cria, lê e liga.
-- O motor roda pelo servidor (chave de serviço), a cada 5 minutos, por /api/public/hooks/automacoes.
CREATE TABLE IF NOT EXISTS public.automacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  descricao text NOT NULL DEFAULT '',
  -- desligada: não roda; teste: roda e registra o que faria, sem fazer; ligada: faz.
  estado text NOT NULL DEFAULT 'desligada' CHECK (estado IN ('desligada', 'teste', 'ligada')),
  gatilho jsonb NOT NULL,
  condicoes jsonb NOT NULL DEFAULT '[]'::jsonb,
  passos jsonb NOT NULL,
  limite_diario integer NOT NULL DEFAULT 100 CHECK (limite_diario BETWEEN 1 AND 5000),
  cenario text,
  criada_com_ia boolean NOT NULL DEFAULT false,
  -- Só entra o que acontecer depois de ligar (ou testar): nada de disparo no histórico.
  ultimo_check timestamptz,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  atualizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.automacao_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  automacao_id uuid NOT NULL REFERENCES public.automacoes(id) ON DELETE CASCADE,
  entidade text NOT NULL,
  registro_id text NOT NULL,
  -- Diferencia entradas legítimas do mesmo registro (ex.: a renovação de cada ano, cada etapa).
  chave text NOT NULL DEFAULT '',
  teste boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada', 'concluida', 'erro', 'cancelada')),
  passo_atual integer NOT NULL DEFAULT 0,
  proxima_em timestamptz NOT NULL DEFAULT now(),
  titulo text,
  log jsonb NOT NULL DEFAULT '[]'::jsonb,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (automacao_id, entidade, registro_id, chave)
);
CREATE INDEX IF NOT EXISTS automacao_execucoes_fila ON public.automacao_execucoes (status, proxima_em);
CREATE INDEX IF NOT EXISTS automacao_execucoes_por_automacao ON public.automacao_execucoes (automacao_id, created_at DESC);

ALTER TABLE public.automacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automacao_execucoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS automacoes_gestao ON public.automacoes;
CREATE POLICY automacoes_gestao ON public.automacoes FOR ALL TO authenticated
  USING (public.is_manager(auth.uid())) WITH CHECK (public.is_manager(auth.uid()));
DROP POLICY IF EXISTS automacao_execucoes_gestao ON public.automacao_execucoes;
CREATE POLICY automacao_execucoes_gestao ON public.automacao_execucoes FOR SELECT TO authenticated
  USING (public.is_manager(auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automacoes TO authenticated;
GRANT SELECT ON public.automacao_execucoes TO authenticated;
GRANT ALL ON public.automacoes, public.automacao_execucoes TO service_role;

-- Negócios abertos sem atividade há X dias (gatilho "sem atividade" de negócio).
-- A última atividade é a do histórico do negócio; sem histórico, a criação. Congelado não conta.
CREATE OR REPLACE FUNCTION public.automacao_negocios_parados(_dias integer, _limite integer DEFAULT 500)
RETURNS TABLE (deal_id uuid, ultima timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, greatest(d.created_at, max(a.occurred_at)) AS ultima
  FROM deals d LEFT JOIN deal_activities a ON a.deal_id = d.id
  WHERE d.status = 'open' AND NOT d.exemplo AND (d.congelado_ate IS NULL OR d.congelado_ate < current_date)
  GROUP BY d.id
  HAVING greatest(d.created_at, max(a.occurred_at)) < now() - make_interval(days => _dias)
  ORDER BY 2 DESC
  LIMIT _limite;
$$;
REVOKE ALL ON FUNCTION public.automacao_negocios_parados(integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.automacao_negocios_parados(integer, integer) TO service_role;

-- Aviso no sino vindo de automação.
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo = ANY (ARRAY[
  'mencao', 'ganho_para_faturar', 'pendencia_adm', 'pendencia_respondida', 'requerimento', 'trainer',
  'licenca', 'comissao', 'contrato', 'turma', 'carteira', 'proposta', 'ficha', 'conta_azul',
  'negocio_retomado', 'ticket', 'sales_coach', 'automacao'
]));

-- Motor a cada 5 minutos (mesmo token dos outros ganchos internos).
SELECT cron.unschedule('automacoes-tick') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'automacoes-tick');
SELECT cron.schedule('automacoes-tick', '*/5 * * * *', $$
  SELECT net.http_post(
    url := 'https://project--773e2ce3-3b97-4224-ac14-c22657fc102a.lovable.app/api/public/hooks/automacoes?token=' || (SELECT value->>'token' FROM public.cs_settings WHERE key = 'email_inbound'),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

NOTIFY pgrst, 'reload schema';
