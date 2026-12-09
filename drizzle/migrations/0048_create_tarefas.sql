CREATE TABLE public.tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  owner_id uuid NOT NULL,
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 200),
  tipo text NOT NULL DEFAULT 'outro' CHECK (tipo IN ('ligacao','email','whatsapp','reuniao','visita','outro')),
  vence_em timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','feita','cancelada')),
  feita_em timestamptz,
  feita_por uuid,
  notas text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tarefas_owner_vence_idx ON public.tarefas (owner_id, vence_em) WHERE status = 'aberta';
CREATE INDEX tarefas_company_idx ON public.tarefas (company_id);
ALTER TABLE public.tarefas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tarefas_ler" ON public.tarefas FOR SELECT TO authenticated USING (true);
CREATE POLICY "tarefas_criar" ON public.tarefas FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tarefas_editar" ON public.tarefas FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR created_by = auth.uid() OR public.is_manager(auth.uid()));
CREATE POLICY "tarefas_apagar" ON public.tarefas FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_manager(auth.uid()));
CREATE TRIGGER tarefas_touch BEFORE UPDATE ON public.tarefas
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();