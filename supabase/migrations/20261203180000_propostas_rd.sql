-- Propostas comerciais importadas do RD Station CRM (API v2).
-- Idempotente: pode rodar de novo sem efeito colateral.
--
-- rd_proposal_id é a chave da proposta no RD. O índice único parcial permite
-- várias propostas do Compass (coluna nula) e impede gravar a mesma proposta
-- do RD duas vezes.
-- rd_public_url é o link público
-- https://crm.rdstation.com/public/proposals/{id}?token={token}

ALTER TABLE public.propostas
  ADD COLUMN IF NOT EXISTS rd_proposal_id text,
  ADD COLUMN IF NOT EXISTS rd_public_url text;

CREATE UNIQUE INDEX IF NOT EXISTS propostas_rd_proposal_id_uidx
  ON public.propostas (rd_proposal_id)
  WHERE rd_proposal_id IS NOT NULL;

COMMENT ON COLUMN public.propostas.rd_proposal_id IS
  'Id da proposta no RD Station CRM. Nulo nas propostas criadas no Compass.';
COMMENT ON COLUMN public.propostas.rd_public_url IS
  'Link público da proposta no RD, quando ela foi importada de lá.';
