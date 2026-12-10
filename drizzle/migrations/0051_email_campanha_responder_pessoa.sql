-- REQUIRES MIGRATION. Aditiva. Não aplicar sem o ok de quem cuida do banco.
-- Não mexe no responder_para das campanhas já gravadas.
-- 'pessoa' = a resposta vai para um usuário do Compass (profiles).
-- Sem o e-mail dele, vale o responder_para da campanha.

ALTER TABLE public.email_campanhas
  DROP CONSTRAINT IF EXISTS email_campanhas_responder_para_modo_check;

ALTER TABLE public.email_campanhas
  ADD CONSTRAINT email_campanhas_responder_para_modo_check
  CHECK (responder_para_modo IN ('fixo', 'executivo', 'pessoa'));

ALTER TABLE public.email_campanhas
  ADD COLUMN IF NOT EXISTS responder_para_usuario_id uuid
  REFERENCES public.profiles (id) ON DELETE SET NULL;

-- Rollback (não roda com esta migração):
-- UPDATE public.email_campanhas SET responder_para_modo = 'fixo'
--  WHERE responder_para_modo = 'pessoa';
-- ALTER TABLE public.email_campanhas DROP CONSTRAINT IF EXISTS email_campanhas_responder_para_modo_check;
-- ALTER TABLE public.email_campanhas ADD CONSTRAINT email_campanhas_responder_para_modo_check
--  CHECK (responder_para_modo IN ('fixo', 'executivo'));
-- ALTER TABLE public.email_campanhas DROP COLUMN IF EXISTS responder_para_usuario_id;
