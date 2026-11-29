-- Nome da empresa acompanha o RD.
-- A releitura diária relê os negócios do RD, mas a empresa só era gravada na migração: quando a
-- organização mudava de nome no RD ("Scal" virou "Streparava Brasil"), o Compass ficava com o nome
-- antigo e a busca não achava a empresa. No fim de cada releitura, o nome passa a ser o da organização
-- no negócio mais recente do RD — só onde o nome ainda é do RD (provenance.nome <> 'manual').
-- O nome antigo fica em provenance.nome_anterior.
CREATE OR REPLACE FUNCTION public.rd_atualizar_nomes_empresas()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  WITH ult AS (
    SELECT DISTINCT ON (raw->'organization'->>'id')
           raw->'organization'->>'id' AS org,
           -- tira espaços e caracteres invisíveis das pontas
           regexp_replace(raw->'organization'->>'name', '^[\s​-‏⁠﻿]+|[\s​-‏⁠﻿]+$', '', 'g') AS nome_rd
    FROM rd_deals
    WHERE raw->'organization'->>'id' IS NOT NULL
    ORDER BY raw->'organization'->>'id', (raw->>'updated_at')::timestamptz DESC NULLS LAST
  )
  UPDATE companies c
  SET nome = u.nome_rd,
      updated_at = now(),
      provenance = coalesce(c.provenance, '{}'::jsonb) || jsonb_build_object('nome', 'rd', 'nome_anterior', c.nome)
  FROM ult u
  WHERE c.rd_org_id = u.org
    AND u.nome_rd <> ''
    AND lower(c.nome) <> lower(u.nome_rd)
    AND coalesce(c.provenance->>'nome', 'rd') <> 'manual';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.rd_atualizar_nomes_empresas() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rd_atualizar_nomes_empresas() TO service_role;
