import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * Busca global da barra do topo.
 *
 * Antes a paleta baixava o kanban inteiro e filtrava no navegador, o que além
 * de pesado (são dezenas de milhares de leads) só olhava para leads — e ainda
 * por cima em campos que não existem: filtrava por "company" e "job_title",
 * quando as colunas são company_name e position. Buscar empresa pelo nome
 * nunca funcionou.
 *
 * Agora a consulta vai ao banco, por ilike, e cobre as três visões da mesma
 * empresa: o lead do SDR, a empresa do comercial e o cliente do CS.
 */

export type ResultadoBusca = {
  tipo: "lead" | "empresa" | "cliente" | "contato" | "negocio";
  id: string;
  titulo: string;
  subtitulo: string | null;
  to: string;
  /** Contato com ativo = false ou lead com oculto_sdr. Só vem com incluirArquivados. */
  arquivado?: boolean;
};

/** Escapa o que o PostgREST trata como curinga ou separador. */
function termoSeguro(q: string): string {
  return q.replace(/[%_,()]/g, " ").trim();
}

export const buscaGlobal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        q: z.string().min(2).max(120),
        /** Contatos com ativo = false e leads oculto_sdr. Padrão: escondidos. */
        incluirArquivados: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const termo = termoSeguro(data.q);
    if (termo.length < 2) return { resultados: [] as ResultadoBusca[] };
    const alvo = `%${termo}%`;
    const incluirArquivados = data.incluirArquivados === true;

    const [leads, empresas, clientes, contatos, negocios] = await Promise.all([
      supabase
        .from("leads")
        .select("id, name, company_name, email, position")
        .eq("oculto_sdr", false)
        .or(`name.ilike.${alvo},company_name.ilike.${alvo},email.ilike.${alvo}`)
        .limit(6),
      // Também pelo nome antigo: a empresa renomeada no RD continua sendo achada.
      supabase
        .from("companies")
        .select("id, uid, nome, segmento, cnpj, provenance")
        .eq("ativo", true)
        .or(`nome.ilike.${alvo},provenance->>nome_anterior.ilike.${alvo}`)
        .limit(6),
      supabase
        .from("cs_clients")
        .select("client_uid, nome_empresa, current_signal")
        .ilike("nome_empresa", alvo)
        .eq("ativo", true)
        .limit(6),
      // Contato da empresa (quem participa da reunião, não só quem virou lead).
      supabase
        .from("contacts")
        .select("id, nome, email, cargo, company_id, ativo, companies:company_id(nome)")
        .or(`nome.ilike.${alvo},email.ilike.${alvo}`)
        .eq("ativo", true)
        .limit(6),
      supabase
        .from("deals")
        .select("id, nome, status, companies:company_id(nome)")
        .ilike("nome", alvo)
        .eq("exemplo", false)
        .is("absorvido_por", null)
        .order("updated_at", { ascending: false })
        .limit(6),
    ]);

    const resultados: ResultadoBusca[] = [];

    /*
     * Lead com oculto_sdr (base de marketing, card antigo) e contato com
     * ativo = false ficam de fora. "Mostrar arquivados" é que os traz, e a
     * leitura do lead oculto usa a chave do servidor porque a RLS esconde.
     */
    const visiveis = leads.data ?? [];
    let foraDoKanban: typeof visiveis = [];
    let contatosArquivados: NonNullable<typeof contatos.data> = [];
    if (incluirArquivados) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [ocultos, inativos] = await Promise.all([
        supabaseAdmin
          .from("leads")
          .select("id, name, company_name, email, position")
          .eq("oculto_sdr", true)
          .or(`name.ilike.${alvo},company_name.ilike.${alvo},email.ilike.${alvo}`)
          .limit(6),
        supabase
          .from("contacts")
          .select("id, nome, email, cargo, company_id, ativo, companies:company_id(nome)")
          .or(`nome.ilike.${alvo},email.ilike.${alvo}`)
          .eq("ativo", false)
          .limit(6),
      ]);
      foraDoKanban = (ocultos.data ?? []) as typeof visiveis;
      contatosArquivados = inativos.data ?? [];
    }

    for (const l of visiveis) {
      resultados.push({
        tipo: "lead",
        id: l.id as string,
        titulo: (l.name as string) || "Lead sem nome",
        subtitulo:
          [l.company_name, l.position].filter(Boolean).join(" · ") || (l.email as string) || null,
        to: `/lead/${l.id}`,
      });
    }

    for (const l of foraDoKanban) {
      resultados.push({
        tipo: "lead",
        id: l.id as string,
        titulo: (l.name as string) || "Lead sem nome",
        subtitulo:
          [
            [l.company_name, l.position].filter(Boolean).join(" · ") || (l.email as string),
            "arquivado",
          ]
            .filter(Boolean)
            .join(" · ") || null,
        to: `/lead/${l.id}`,
        arquivado: true,
      });
    }

    for (const e of empresas.data ?? []) {
      const anterior = (e.provenance as { nome_anterior?: string } | null)?.nome_anterior;
      resultados.push({
        tipo: "empresa",
        id: e.id as string,
        titulo: (e.nome as string) || "Empresa sem nome",
        subtitulo:
          [anterior ? `antes ${anterior}` : null, (e.segmento as string) || (e.cnpj as string)]
            .filter(Boolean)
            .join(" · ") || null,
        // a ficha da empresa, com o resumo de todos os times
        to: `/empresas/${e.id}`,
      });
    }

    const nomeDaEmpresa = (x: unknown) => (x as { nome?: string | null } | null)?.nome ?? null;
    for (const c of [...(contatos.data ?? []), ...contatosArquivados]) {
      const arquivado = c.ativo === false;
      resultados.push({
        tipo: "contato",
        id: c.id as string,
        titulo: (c.nome as string) || (c.email as string) || "Contato sem nome",
        subtitulo:
          [
            nomeDaEmpresa(c.companies),
            c.cargo as string | null,
            c.email as string | null,
            arquivado ? "arquivado" : null,
          ]
            .filter(Boolean)
            .join(" · ") || null,
        to: c.company_id ? `/empresas/${c.company_id}` : "/contatos",
        arquivado,
      });
    }

    const STATUS: Record<string, string> = { open: "aberto", won: "ganho", lost: "perdido" };
    for (const d of negocios.data ?? []) {
      resultados.push({
        tipo: "negocio",
        id: d.id as string,
        titulo: (d.nome as string) || "Negócio sem nome",
        subtitulo:
          [nomeDaEmpresa(d.companies), STATUS[d.status as string] ?? (d.status as string)]
            .filter(Boolean)
            .join(" · ") || null,
        to: `/negocio/${d.id}`,
      });
    }

    for (const c of clientes.data ?? []) {
      resultados.push({
        tipo: "cliente",
        id: c.client_uid as string,
        titulo: (c.nome_empresa as string) || "Cliente sem nome",
        subtitulo: `Customer Success · sinaleira ${c.current_signal}`,
        to: `/empresas/${c.client_uid}`,
      });
    }

    return { resultados };
  });
