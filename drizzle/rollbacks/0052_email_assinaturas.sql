-- ROLLBACK de 0052_email_assinaturas.
-- Não entra no journal do Drizzle. Não aplicar junto com as migrações.
-- Apaga a tabela e as 18 linhas da semente. Não mexe em campanha nem em envio.

DROP POLICY IF EXISTS email_assinaturas_ler ON public.email_assinaturas;
DROP TABLE IF EXISTS public.email_assinaturas;

NOTIFY pgrst, 'reload schema';
