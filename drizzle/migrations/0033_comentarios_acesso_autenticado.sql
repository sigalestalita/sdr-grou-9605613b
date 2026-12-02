REVOKE ALL ON public.mkt_plano_comentarios FROM anon;
REVOKE ALL ON public.mkt_plano_comentarios FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON public.mkt_plano_comentarios TO authenticated;
GRANT ALL ON public.mkt_plano_comentarios TO service_role;
REVOKE ALL ON FUNCTION public.mkt_comentario_guarda() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.mkt_revisao_guarda() FROM PUBLIC,anon;
NOTIFY pgrst,'reload schema';