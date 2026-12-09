-- REQUIRES MIGRATION. Aditiva. Não aplicar sem o ok de quem cuida do banco.
-- Campanhas existentes ficam em 'fixo' e o envio não muda.
-- 'executivo' = cada destinatário responde para o e-mail do dono da empresa;
-- sem dono, vale responder_para. responder_para_usado guarda o endereço
-- daquele envio (só preenchido nesse modo).

ALTER TABLE public.email_campanhas
  ADD COLUMN IF NOT EXISTS responder_para_modo text NOT NULL DEFAULT 'fixo'
  CHECK (responder_para_modo IN ('fixo', 'executivo'));

ALTER TABLE public.email_envios
  ADD COLUMN IF NOT EXISTS responder_para_usado text;
