-- Automações: e-mail rastreado (abertura/clique) e ramos "se".
--
-- O e-mail de uma automação vira uma linha de email_envios (como o e-mail
-- marketing), com o mesmo token de abertura/clique/descadastro. Sem campanha:
-- a linha guarda a automação, a entrada da fila e o passo que enviou, para o
-- ramo "se abriu / se clicou" e para o gatilho "abriu / clicou num e-mail".

ALTER TABLE public.email_envios ALTER COLUMN campanha_id DROP NOT NULL;
ALTER TABLE public.email_envios
  ADD COLUMN IF NOT EXISTS automacao_id uuid REFERENCES public.automacoes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS execucao_id uuid,
  ADD COLUMN IF NOT EXISTS passo_id text,
  ADD COLUMN IF NOT EXISTS entidade text,
  ADD COLUMN IF NOT EXISTS registro_id text,
  ADD COLUMN IF NOT EXISTS assunto text;

CREATE INDEX IF NOT EXISTS email_envios_execucao ON public.email_envios (execucao_id, passo_id)
  WHERE execucao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_envios_aberto ON public.email_envios (aberto_em) WHERE aberto_em IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_envios_clicado ON public.email_envios (clicado_em) WHERE clicado_em IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_envios_automacao ON public.email_envios (automacao_id)
  WHERE automacao_id IS NOT NULL;

-- Onde a entrada está no fluxo com ramos: [2, "entao", 0] = 1º passo do "sim" do 3º passo.
ALTER TABLE public.automacao_execucoes ADD COLUMN IF NOT EXISTS cursor jsonb;

NOTIFY pgrst, 'reload schema';
