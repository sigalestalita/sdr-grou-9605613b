-- Caixa de e-mail: convite de agenda lido do anexo .ics e e-mail interno fora de "De clientes".
ALTER TABLE public.cs_emails ADD COLUMN IF NOT EXISTS convite jsonb;

-- E-mails ligados a um cliente só porque o endereço era da própria Grou
-- (havia uma ficha "Grou" com contato @grougp.com.br): desfaz o vínculo.
UPDATE public.cs_emails e
   SET client_uid = NULL
 WHERE e.client_uid IS NOT NULL
   AND (
     (e.direction = 'inbound' AND lower(e.from_email) LIKE '%@grougp.com.br')
     OR (e.direction = 'outbound' AND NOT EXISTS (
           SELECT 1 FROM unnest(coalesce(e.to_emails, '{}') || coalesce(e.cc_emails, '{}')) a
            WHERE lower(a) NOT LIKE '%@grougp.com.br'))
   );
