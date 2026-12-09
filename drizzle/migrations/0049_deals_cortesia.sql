-- Venda de cortesia: ganho registrado sem cobrança (R$ 0), separado de agenda com valor 0.
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS cortesia boolean NOT NULL DEFAULT false;