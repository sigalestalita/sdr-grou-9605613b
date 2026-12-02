CREATE TABLE public.mkt_argumentos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tipo text NOT NULL CHECK(tipo IN ('produto','prova','objecao','regra_texto','regra_lgpd','cta','sazonal')), titulo text NOT NULL, texto text NOT NULL, produto_id uuid REFERENCES public.products(id) ON DELETE SET NULL, turma_id uuid REFERENCES public.turmas(id) ON DELETE SET NULL, fonte text NOT NULL DEFAULT '', valido_ate date, aprovado boolean NOT NULL DEFAULT false, arquivado boolean NOT NULL DEFAULT false, criado_por uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE ON public.mkt_argumentos TO authenticated;
GRANT ALL ON public.mkt_argumentos TO service_role;
ALTER TABLE public.mkt_argumentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY mkt_argumentos_ler ON public.mkt_argumentos FOR SELECT TO authenticated USING (true);
CREATE POLICY mkt_argumentos_criar ON public.mkt_argumentos FOR INSERT TO authenticated WITH CHECK (criado_por=auth.uid() AND NOT aprovado AND NOT arquivado);
CREATE POLICY mkt_argumentos_editar ON public.mkt_argumentos FOR UPDATE TO authenticated USING (public.is_manager(auth.uid()) OR criado_por=auth.uid()) WITH CHECK (public.is_manager(auth.uid()) OR (criado_por=auth.uid() AND NOT aprovado));
CREATE TABLE public.mkt_planos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text NOT NULL, origem text NOT NULL DEFAULT 'marketing' CHECK(origem IN ('cs','comercial','marketing','outro')), solicitante text NOT NULL DEFAULT '', briefing_texto text NOT NULL DEFAULT '', briefing jsonb NOT NULL DEFAULT '{}', perguntas jsonb NOT NULL DEFAULT '[]', plano jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'rascunho' CHECK(status IN ('rascunho','em_revisao','aprovado','publicado','arquivado')), inicio date, fim date, criado_por uuid DEFAULT auth.uid(), aprovado_por uuid, aprovado_em timestamptz, publicado_em timestamptz, criados jsonb NOT NULL DEFAULT '{"segmentos":{},"campanhas":{},"whatsapp":{},"templates":{}}', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE ON public.mkt_planos TO authenticated;
GRANT ALL ON public.mkt_planos TO service_role;
ALTER TABLE public.mkt_planos ENABLE ROW LEVEL SECURITY;
CREATE POLICY mkt_planos_ler ON public.mkt_planos FOR SELECT TO authenticated USING (true);
CREATE POLICY mkt_planos_criar ON public.mkt_planos FOR INSERT TO authenticated WITH CHECK (criado_por=auth.uid() AND status='rascunho' AND aprovado_por IS NULL AND aprovado_em IS NULL AND publicado_em IS NULL AND criados='{"segmentos":{},"campanhas":{},"whatsapp":{},"templates":{}}'::jsonb);
CREATE POLICY mkt_planos_editar ON public.mkt_planos FOR UPDATE TO authenticated USING (public.is_manager(auth.uid()) OR status IN ('rascunho','em_revisao')) WITH CHECK (public.is_manager(auth.uid()) OR status IN ('rascunho','em_revisao'));
CREATE FUNCTION public.mkt_guarda_edicao() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
IF auth.uid() IS NOT NULL THEN
 IF NEW.criado_por IS DISTINCT FROM OLD.criado_por THEN RAISE EXCEPTION 'Autoria não pode ser alterada'; END IF;
 IF TG_TABLE_NAME='mkt_argumentos' THEN
  IF (NEW.texto,NEW.titulo,NEW.tipo,NEW.fonte,NEW.valido_ate,NEW.produto_id,NEW.turma_id) IS DISTINCT FROM (OLD.texto,OLD.titulo,OLD.tipo,OLD.fonte,OLD.valido_ate,OLD.produto_id,OLD.turma_id) THEN NEW.aprovado=false; END IF;
  IF NOT public.is_manager(auth.uid()) AND (NEW.aprovado OR NEW.arquivado IS DISTINCT FROM OLD.arquivado) THEN RAISE EXCEPTION 'Só gestão aprova ou arquiva argumentos'; END IF;
 ELSE
  IF NOT public.is_manager(auth.uid()) AND ((NEW.aprovado_por,NEW.aprovado_em,NEW.publicado_em,NEW.criados) IS DISTINCT FROM (OLD.aprovado_por,OLD.aprovado_em,OLD.publicado_em,OLD.criados) OR NEW.status NOT IN ('rascunho','em_revisao')) THEN RAISE EXCEPTION 'Só gestão aprova ou publica planos'; END IF;
  IF (NEW.nome,NEW.origem,NEW.solicitante,NEW.briefing_texto,NEW.briefing,NEW.perguntas,NEW.plano,NEW.inicio,NEW.fim) IS DISTINCT FROM (OLD.nome,OLD.origem,OLD.solicitante,OLD.briefing_texto,OLD.briefing,OLD.perguntas,OLD.plano,OLD.inicio,OLD.fim) THEN NEW.status='rascunho'; NEW.aprovado_por=NULL; NEW.aprovado_em=NULL; END IF;
 END IF;
END IF;
NEW.updated_at=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER mkt_argumentos_guarda BEFORE UPDATE ON public.mkt_argumentos FOR EACH ROW EXECUTE FUNCTION public.mkt_guarda_edicao();
CREATE TRIGGER mkt_planos_guarda BEFORE UPDATE ON public.mkt_planos FOR EACH ROW EXECUTE FUNCTION public.mkt_guarda_edicao();
ALTER TABLE public.email_segmentos ADD COLUMN plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE SET NULL;
ALTER TABLE public.email_campanhas ADD COLUMN plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE SET NULL;
ALTER TABLE public.whatsapp_campaigns ADD COLUMN plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE SET NULL;
CREATE INDEX ON public.email_segmentos(plano_id); CREATE INDEX ON public.email_campanhas(plano_id); CREATE INDEX ON public.mkt_planos(status,updated_at DESC);
INSERT INTO public.mkt_argumentos(tipo,titulo,texto,fonte,valido_ate,aprovado) VALUES
('regra_texto','Capacitação PDA','Usar Capacitação PDA, nunca Certificação para o curso.','',NULL,true),
('regra_texto','Sem travessão','Não usar travessão (— ou –).','',NULL,true),
('regra_texto','O Lumi','Lumi é masculino: o Lumi, nunca a Lumi ou da Lumi.','',NULL,true),
('regra_texto','Sem ameaças','Não usar ameaça de multa ou prazo de fiscalização.','',NULL,true),
('regra_texto','Personalização verificada','Não usar nome da pessoa/empresa como variável sem checar a base.','',NULL,true),
('regra_lgpd','Relacionamento e descadastro','Clientes ativos e leads com relacionamento: base de legítimo interesse; todo e-mail sai com descadastro (já é automático); quem pedir para sair por resposta deve ser descadastrado à mão no mesmo dia.','',NULL,true),
('prova','Workshop NR-1 aplicada às Lideranças','Workshop NR-1 aplicada às Lideranças: 6 horas em 3 encontros de 2h, presencial ou online, até 20 líderes por turma; pré-curso na Grou Academy; plano de ação individual com meta, indicador e prazo; certificado de conclusão.','https://grougp.com.br/consulting/nr1-liderancas/',NULL,true),
('prova','NR-1: revisar em março de 2027','Desde maio de 2026 os riscos psicossociais fazem parte do PGR (NR-1, Portaria MTE 1.419/2024). As sanções estão suspensas no STF desde 25/06/2026, mas a norma continua valendo.','','2027-03-31',true),
('prova','Capacitação Analista Comportamental PDA','Capacitação Analista Comportamental PDA: 9h na turma aberta ou 12h in company, online ou presencial; para RH, líderes e consultores.','https://grougp.com.br/consulting/capacitacao-pda/',NULL,true),
('prova','Ecossistema Grou','A Grou é um ecossistema de soluções para gestão de pessoas há mais de 20 anos, representante exclusiva da PDA International no Brasil; mais de 2.000 empresas usam as ferramentas.','',NULL,true),
('cta','WhatsApp da Grou','WhatsApp da Grou: https://wa.me/5551991892049 (com ?text= de mensagem pronta).','',NULL,true),
('cta','Responder o e-mail','Responder o e-mail: o time de CS monta a proposta.','',NULL,true);
NOTIFY pgrst, 'reload schema';