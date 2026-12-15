ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS papel text,
  ADD COLUMN IF NOT EXISTS nota_interna text,
  ADD COLUMN IF NOT EXISTS nota_interna_por uuid,
  ADD COLUMN IF NOT EXISTS nota_interna_em timestamptz;