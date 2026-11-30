-- Origem (deals.fonte) preenchida sozinha quando o negócio não tem.
--
-- Mais da metade das vendas ganhas no RD não tem "Fonte". O Compass passa a
-- deduzir a origem, nesta ordem, e marca provenance.fonte = 'derivada' (com o
-- motivo em provenance.fonte_de):
--   1. a fonte original do próprio negócio (backup do HubSpot);
--   2. o lead do SDR que virou este negócio (deal_id / rd_deal_id);
--   3. empresa que já comprou antes (negócio ganho com valor), ou tipo de venda Up/Cross Sell → carteira
--      (a fonte do último negócio ganho se for de carteira; senão "Carteira ativa");
--   4. o lead mais recente do contato (antes do negócio);
--   5. a "Fonte de leads" / "Fonte original" do contato no RD (espelho rd_contacts);
--   6. a fonte original da empresa.
-- Valor escolhido por alguém (provenance 'manual') ou vindo do RD nunca é trocado;
-- o RD sem fonte não apaga a derivada.

CREATE INDEX IF NOT EXISTS idx_leads_deal ON public.leads (deal_id) WHERE deal_id IS NOT NULL;

/** Código de origem do lead (meta_ads…) → o nome usado no RD; vazio para o que não diz nada. */
CREATE OR REPLACE FUNCTION public.fonte_legivel(_fonte text, _canal text DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN v IS NULL THEN NULL
    WHEN lower(v) IN ('rd_marketing','campaign_upload','manual','desconhecido','fontes off-line','null','-')
      OR v ILIKE 'RD Station CRM%' THEN NULL
    WHEN lower(v) = 'meta_ads' THEN 'Busca Paga | Facebook Ads'
    WHEN lower(v) = 'whatsapp_inbound' THEN 'Inbound - WhatsApp'
    WHEN lower(v) = 'organico_outbound' THEN 'Outbound'
    ELSE v END
  FROM (SELECT coalesce(
    CASE WHEN lower(nullif(trim(_fonte),'')) IN ('rd_marketing','campaign_upload','manual','desconhecido') THEN NULL ELSE nullif(trim(_fonte),'') END,
    nullif(trim(_canal),'')) AS v) x
$$;

CREATE OR REPLACE FUNCTION public.fonte_derivada_do_negocio(
  _id uuid, _company uuid, _contact uuid, _rd_deal text, _tipo text,
  _fonte_original text, _criado timestamptz
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v text;
  ultimo text;
  v_email text;
BEGIN
  -- Quando o negócio veio do RD, vale a data de criação de lá (no Compass é a da importação).
  IF _rd_deal IS NOT NULL THEN
    _criado := coalesce((SELECT rd_created_at FROM rd_deals WHERE rd_id = _rd_deal), _criado);
  END IF;
  -- 1. Fonte original do próprio negócio
  v := fonte_legivel(_fonte_original);
  IF v IS NOT NULL THEN RETURN jsonb_build_object('fonte', v, 'de', 'fonte original do negócio'); END IF;

  -- 2. Lead do SDR que virou este negócio
  SELECT fonte_legivel(l.source, l.channel) INTO v FROM leads l
   WHERE ((_id IS NOT NULL AND l.deal_id = _id) OR (_rd_deal IS NOT NULL AND l.rd_deal_id = _rd_deal))
     AND fonte_legivel(l.source, l.channel) IS NOT NULL
   ORDER BY (l.deal_id = _id) DESC NULLS LAST, l.created_at DESC LIMIT 1;
  IF v IS NOT NULL THEN RETURN jsonb_build_object('fonte', v, 'de', 'lead do SDR'); END IF;

  -- 3. Cliente da casa
  IF _company IS NOT NULL THEN
    SELECT d.fonte INTO ultimo FROM deals d
     WHERE d.company_id = _company AND d.id IS DISTINCT FROM _id AND d.status = 'won'
       AND coalesce(d.amount, 0) > 0
       AND coalesce(d.closed_at_original::timestamptz, d.closed_at, d.created_at) < coalesce(_criado, now())
     ORDER BY coalesce(d.closed_at_original::timestamptz, d.closed_at, d.created_at) DESC LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object('fonte',
        CASE WHEN ultimo IN ('Carteira ativa','Carteira receptiva','Relacionamento') THEN ultimo ELSE 'Carteira ativa' END,
        'de', 'empresa já era cliente');
    END IF;
  END IF;
  IF lower(replace(replace(_tipo, ' ', ''), '_', '')) IN ('upsell', 'crosssell', 'recompra') THEN
    RETURN jsonb_build_object('fonte', 'Carteira ativa', 'de', 'tipo de venda ' || _tipo);
  END IF;

  -- 4. Lead mais recente do contato
  IF _contact IS NOT NULL THEN
    SELECT lower(c.email) INTO v_email FROM contacts c WHERE c.id = _contact;
    SELECT fonte_legivel(l.source, l.channel) INTO v FROM leads l
     WHERE (l.contact_id = _contact OR (v_email IS NOT NULL AND lower(l.email) = v_email))
       AND fonte_legivel(l.source, l.channel) IS NOT NULL
       AND l.created_at <= coalesce(_criado, now()) + interval '1 day'
     ORDER BY l.created_at DESC LIMIT 1;
    IF v IS NOT NULL THEN RETURN jsonb_build_object('fonte', v, 'de', 'lead do contato'); END IF;

    -- 5. Contato no RD (campos "Fonte de leads" e "Fonte original")
    IF v_email IS NOT NULL THEN
      SELECT coalesce(
          fonte_legivel(max(cf->>'value') FILTER (WHERE cf->>'custom_field_id' = '6917959d38bd110019f5767e')),
          fonte_legivel(max(cf->>'value') FILTER (WHERE cf->>'custom_field_id' = '69174a29f5e275001de88355')),
          fonte_legivel(max(cf->>'value') FILTER (WHERE cf->>'custom_field_id' = '69174a31aec13d001668a049')))
        INTO v
        FROM rd_contacts r, jsonb_array_elements(r.raw->'contact_custom_fields') cf
       WHERE lower(r.email) = v_email;
      IF v IS NOT NULL THEN RETURN jsonb_build_object('fonte', v, 'de', 'contato no RD'); END IF;
    END IF;
  END IF;

  -- 6. Fonte original da empresa
  IF _company IS NOT NULL THEN
    SELECT fonte_legivel(c.fonte_original) INTO v FROM companies c WHERE c.id = _company;
    IF v IS NOT NULL THEN RETURN jsonb_build_object('fonte', v, 'de', 'empresa'); END IF;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.fonte_derivada_do_negocio(uuid, uuid, uuid, text, text, text, timestamptz) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.deals_fonte_derivada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r jsonb;
  prov jsonb := coalesce(NEW.provenance, '{}'::jsonb);
BEGIN
  -- Código cru do lead (meta_ads…) vira o nome legível; o que não diz nada fica vazio.
  IF nullif(trim(NEW.fonte), '') IS NOT NULL AND fonte_legivel(NEW.fonte) IS DISTINCT FROM NEW.fonte THEN
    NEW.fonte := fonte_legivel(NEW.fonte);
  END IF;
  IF nullif(trim(NEW.fonte), '') IS NOT NULL THEN
    IF prov->>'fonte' IS DISTINCT FROM 'derivada' AND prov ? 'fonte_de' THEN
      -- Alguém (pessoa ou RD) deu uma fonte de verdade.
      NEW.provenance := prov - 'fonte_de';
    END IF;
    RETURN NEW;
  END IF;
  -- Apagada à mão: fica vazia.
  IF prov->>'fonte' = 'manual' THEN RETURN NEW; END IF;
  -- O RD sem fonte não apaga a derivada.
  IF TG_OP = 'UPDATE' AND nullif(OLD.fonte, '') IS NOT NULL
     AND OLD.provenance->>'fonte' = 'derivada' THEN
    NEW.fonte := OLD.fonte;
    NEW.provenance := prov || jsonb_build_object('fonte', 'derivada', 'fonte_de', OLD.provenance->>'fonte_de');
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
     AND NEW.contact_id IS NOT DISTINCT FROM OLD.contact_id
     AND NEW.tipo_venda IS NOT DISTINCT FROM OLD.tipo_venda
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.fonte IS NOT DISTINCT FROM OLD.fonte THEN
    RETURN NEW;
  END IF;
  r := fonte_derivada_do_negocio(NEW.id, NEW.company_id, NEW.contact_id, NEW.rd_deal_id, NEW.tipo_venda,
         NEW.fonte_original, coalesce(NEW.created_at_original::timestamptz, NEW.created_at, now()));
  IF r IS NOT NULL THEN
    NEW.fonte := r->>'fonte';
    NEW.provenance := prov || jsonb_build_object('fonte', 'derivada', 'fonte_de', r->>'de');
  END IF;
  RETURN NEW;
END $$;

-- "zz": roda depois dos outros BEFORE (empresa garantida, edição manual marcada).
DROP TRIGGER IF EXISTS deals_zz_fonte_derivada ON public.deals;
CREATE TRIGGER deals_zz_fonte_derivada BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deals_fonte_derivada();

/** Preenche os negócios antigos sem fonte, em lotes (chamar até devolver 0). */
CREATE OR REPLACE FUNCTION public.preencher_fontes_derivadas(_limite int DEFAULT 2000)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := 0; d record; r jsonb;
BEGIN
  FOR d IN SELECT id, company_id, contact_id, rd_deal_id, tipo_venda, fonte_original, created_at_original, created_at, provenance
             FROM deals
            WHERE nullif(trim(fonte), '') IS NULL
              AND coalesce(provenance->>'fonte', '') NOT IN ('manual', 'sem_derivacao')
            ORDER BY (status = 'won') DESC, created_at DESC
            LIMIT _limite LOOP
    r := fonte_derivada_do_negocio(d.id, d.company_id, d.contact_id, d.rd_deal_id, d.tipo_venda,
           d.fonte_original, coalesce(d.created_at_original::timestamptz, d.created_at));
    UPDATE deals SET
      fonte = r->>'fonte',
      provenance = coalesce(d.provenance, '{}'::jsonb) || CASE WHEN r IS NULL
        THEN jsonb_build_object('fonte', 'sem_derivacao')
        ELSE jsonb_build_object('fonte', 'derivada', 'fonte_de', r->>'de') END
     WHERE id = d.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.preencher_fontes_derivadas(int) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
