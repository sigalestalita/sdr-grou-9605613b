-- Propostas: quem pode propor pode excluir uma proposta criada ou enviada.
-- A aceita fica (é o registro do aceite do cliente); as visitas vão junto (ON DELETE CASCADE).
DROP POLICY IF EXISTS propostas_delete ON public.propostas;
CREATE POLICY propostas_delete ON public.propostas
  FOR DELETE TO authenticated
  USING (pode_propor(auth.uid()) AND status <> 'aceita');
