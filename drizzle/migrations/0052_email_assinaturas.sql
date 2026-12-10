-- REQUIRES MIGRATION. Aditiva. Não aplicar sem o ok de quem cuida do banco.
-- Assinatura de quem responde o e-mail de campanha. Chave = e-mail em minúsculas.
-- Sem linha ativa (ou sem esta tabela), o envio segue sem assinatura.
-- Não depende da 0051: fixo e executivo funcionam sem o modo "pessoa".
-- Rollback (arquivo à parte, fora do journal): drizzle/rollbacks/0052_email_assinaturas.sql

CREATE TABLE IF NOT EXISTS public.email_assinaturas (
  email text PRIMARY KEY CHECK (email = lower(email) AND position('@' in email) > 1),
  nome_exibicao text NOT NULL,
  cargo text NOT NULL,
  telefone text,
  foto_url text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_assinaturas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_assinaturas_ler ON public.email_assinaturas;
CREATE POLICY email_assinaturas_ler
  ON public.email_assinaturas
  FOR SELECT
  TO authenticated
  USING (true);

GRANT SELECT ON public.email_assinaturas TO authenticated;
GRANT ALL ON public.email_assinaturas TO service_role;

INSERT INTO public.email_assinaturas (email, nome_exibicao, cargo, telefone, foto_url) VALUES
  ('carolina@grougp.com.br', 'Carolina Fuhrmeister', 'CEO', NULL, 'https://compass.grougp.com/assinaturas/fotos/carolina-fuhrmeister.png'),
  ('douglas.ordovas@grougp.com.br', 'Douglas Ordovás', 'Marketing', '+55 51 98321-8842', 'https://compass.grougp.com/assinaturas/fotos/douglas-ordovas.png'),
  ('fabiana@grougp.com.br', 'Fabiana Ribeiro', 'Financial Manager', '+55 51 98580-3848', 'https://compass.grougp.com/assinaturas/fotos/fabiana-netto.png'),
  ('fernanda@grougp.com.br', 'Fernanda Fuhrmeister', 'CEO', NULL, NULL),
  ('isac.rodrigues@grougp.com.br', 'Isac Rodrigues', 'CS', NULL, 'https://compass.grougp.com/assinaturas/fotos/isac-rodrigues.png'),
  ('lauren.garcia@grougp.com.br', 'Lauren Garcia', 'Administrativo', '+55 51 99218-6977', 'https://compass.grougp.com/assinaturas/fotos/lauren-hermes-garcia.png'),
  ('leticia.borges@grougp.com.br', 'Letícia Borges', 'Redatora', '+55 51 98222-5571', 'https://compass.grougp.com/assinaturas/fotos/leticia-borges.png'),
  ('lisiane@grougp.com.br', 'Lisiane Baudini', 'Comercial', NULL, 'https://compass.grougp.com/assinaturas/fotos/lisiane-baudini.png'),
  ('luciana.masiero@grougp.com.br', 'Luciana Masiero', 'Trainer e Líder Técnica', '+55 51 98954-1167', 'https://compass.grougp.com/assinaturas/fotos/luciana-masiero.png'),
  ('maicon.pellizzaro@grougp.com.br', 'Maicon Pellizzaro', 'Executivo de Negócios I', '+55 51 99191-5875', 'https://compass.grougp.com/assinaturas/fotos/maicon-pellizzaro.png'),
  ('marcela.vaz@grougp.com.br', 'Marcela Vaz', 'CS', '+55 51 99525-3272', 'https://compass.grougp.com/assinaturas/fotos/marcela-vaz.png'),
  ('mariana.borges@grougp.com.br', 'Mariana Borges', 'Canais', NULL, 'https://compass.grougp.com/assinaturas/fotos/mariana-borges.png'),
  ('mariana@grougp.com.br', 'Mariana Uebel', 'CEO', NULL, 'https://compass.grougp.com/assinaturas/fotos/mariana-uebel.png'),
  ('natalia.ramuno@grougp.com.br', 'Natália Ramuno', 'Marketing', NULL, 'https://compass.grougp.com/assinaturas/fotos/natalia-ramuno.png'),
  ('tais.oliari@grougp.com.br', 'Taís Oliari', 'Comercial', NULL, 'https://compass.grougp.com/assinaturas/fotos/tais-oliari.png'),
  ('talita.sigales@grougp.com.br', 'Talita Sigales', 'Head of Growth & Marketing', NULL, 'https://compass.grougp.com/assinaturas/fotos/talita-sigales.png'),
  ('yago.siman@grougp.com.br', 'Yago Siman', 'Marketing', '+55 51 99717-9727', 'https://compass.grougp.com/assinaturas/fotos/yago-siman.png'),
  ('marketing@grougp.com.br', 'Marketing Grou', 'Marketing', NULL, NULL)
ON CONFLICT (email) DO UPDATE SET
  nome_exibicao = EXCLUDED.nome_exibicao,
  cargo = EXCLUDED.cargo,
  telefone = EXCLUDED.telefone,
  foto_url = EXCLUDED.foto_url,
  updated_at = now();

NOTIFY pgrst, 'reload schema';
