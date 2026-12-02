ALTER TABLE public.mkt_revisor_pecas ADD COLUMN conteudo jsonb;
NOTIFY pgrst, 'reload schema';