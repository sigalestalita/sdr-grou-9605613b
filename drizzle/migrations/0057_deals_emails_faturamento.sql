ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS emails_faturamento text[] NOT NULL DEFAULT '{}';