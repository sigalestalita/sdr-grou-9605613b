import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { contemTodas, ordemDaBusca, padraoDaPalavra, palavrasDaBusca } from "@/lib/busca/termos";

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
 *
 * 15/12/2026 (revisão com o CS): cada palavra é procurada separada, em
 * qualquer ordem e sem acento ("Milena Goulart" acha "Milena Pimentel
 * Fernandes Goulart"), e o cliente também é achado pelo nome da base PDA
 * (login): "Gente e Gestão" leva à Hyundai - CAOA. Regras em busca/termos.ts.
 */

/** Uma condição por palavra (E entre palavras, OU entre campos). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function porPalavras<T extends { or: (f: string) => any }>(
  consulta: T,
  campos: string[],
  palavras: string[],
): T {
  let q = consulta;
  for (const p of palavras) {
    const padrao = padraoDaPalavra(p);
    q = q.or(campos.map((c) => `${c}.ilike.${padrao}`).join(","));
  }
  return q;
}

/** Confere sem acento, ordena por proximidade e corta. */
function melhores<T>(
  linhas: T[],
  texto: (l: T) => string,
  /** Um ou mais rótulos (nome, base PDA…): vale o que chega mais perto da busca. */
  titulo: (l: T) => string | string[],
  palavras: string[],
  q: string,
  n = 6,
): T[] {
  const nota = (l: T) => Math.min(...[titulo(l)].flat().map((t) => ordemDaBusca(t, q)));
  return linhas
    .filter((l) => contemTodas(texto(l), palavras))
    .sort((a, b) => nota(a) - nota(b))
    .slice(0, n);
}
const LER = 40;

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
    const palavras = palavrasDaBusca(data.q);
    if (termo.length < 2 || palavras.length === 0) return { resultados: [] as ResultadoBusca[] };
    const txt = (...v: unknown[]) => v.filter(Boolean).join(" ");
    const incluirArquivados = data.incluirArquivados === true;

    const [leads, empresas, clientes, contatos, negocios] = await Promise.all([
      porPalavras(
        supabase
          .from("leads")
          .select("id, name, company_name, email, position")
          .eq("oculto_sdr", false),
        ["name", "company_name", "email"],
        palavras,
      ).limit(LER),
      // Também pelo nome antigo: a empresa renomeada no RD continua sendo achada.
      porPalavras(
        supabase
          .from("companies")
          .select("id, uid, nome, segmento, cnpj, provenance")
          .eq("ativo", true),
        ["nome", "provenance->>nome_anterior"],
        palavras,
      ).limit(LER),
      // Também pelo nome da base PDA (login), que costuma ser diferente do da empresa.
      porPalavras(
        supabase
          .from("cs_clients")
          .select("client_uid, nome_empresa, current_signal, login_pda")
          .eq("ativo", true),
        ["nome_empresa", "login_pda"],
        palavras,
      ).limit(LER),
      // Contato da empresa (quem participa da reunião, não só quem virou lead).
      porPalavras(
        supabase
          .from("contacts")
          .select("id, nome, email, cargo, company_id, ativo, companies:company_id(nome)")
          .eq("ativo", true),
        ["nome", "email"],
        palavras,
      ).limit(LER),
      porPalavras(
        supabase
          .from("deals")
          .select("id, nome, status, companies:company_id(nome)")
          .eq("exemplo", false)
          .is("absorvido_por", null),
        ["nome"],
        palavras,
      )
        .order("updated_at", { ascending: false })
        .limit(LER),
    ]);

    const resultados: ResultadoBusca[] = [];

    /*
     * Lead com oculto_sdr (base de marketing, card antigo) e contato com
     * ativo = false ficam de fora. "Mostrar arquivados" é que os traz, e a
     * leitura do lead oculto usa a chave do servidor porque a RLS esconde.
     */
    type LeadLinha = NonNullable<typeof leads.data>[number];
    const textoLead = (l: LeadLinha) => txt(l.name, l.company_name, l.email);
    const tituloLead = (l: LeadLinha) => String(l.name ?? "");
    const visiveis = melhores(leads.data ?? [], textoLead, tituloLead, palavras, termo);
    let foraDoKanban: typeof visiveis = [];
    let contatosArquivados: NonNullable<typeof contatos.data> = [];
    if (incluirArquivados) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [ocultos, inativos] = await Promise.all([
        porPalavras(
          supabaseAdmin
            .from("leads")
            .select("id, name, company_name, email, position")
            .eq("oculto_sdr", true),
          ["name", "company_name", "email"],
          palavras,
        ).limit(LER),
        porPalavras(
          supabase
            .from("contacts")
            .select("id, nome, email, cargo, company_id, ativo, companies:company_id(nome)")
            .eq("ativo", false),
          ["nome", "email"],
          palavras,
        ).limit(LER),
      ]);
      foraDoKanban = melhores(
        (ocultos.data ?? []) as typeof visiveis,
        textoLead,
        tituloLead,
        palavras,
        termo,
      );
      contatosArquivados = melhores(
        inativos.data ?? [],
        (c) => txt(c.nome, c.email),
        (c) => String(c.nome ?? ""),
        palavras,
        termo,
      );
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

    const empresasAchadas = melhores(
      empresas.data ?? [],
      (e) => txt(e.nome, (e.provenance as { nome_anterior?: string } | null)?.nome_anterior),
      (e) => String(e.nome ?? ""),
      palavras,
      termo,
    );
    for (const e of empresasAchadas) {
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
    const contatosAchados = melhores(
      contatos.data ?? [],
      (c) => txt(c.nome, c.email),
      (c) => String(c.nome ?? ""),
      palavras,
      termo,
    );
    for (const c of [...contatosAchados, ...contatosArquivados]) {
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
    const negociosAchados = (negocios.data ?? [])
      .filter((d) => contemTodas(String(d.nome ?? ""), palavras))
      .slice(0, 6);
    for (const d of negociosAchados) {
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

    const clientesAchados = melhores(
      clientes.data ?? [],
      (c) => txt(c.nome_empresa, c.login_pda),
      (c) => [String(c.nome_empresa ?? ""), String(c.login_pda ?? "")].filter(Boolean),
      palavras,
      termo,
    );
    for (const c of clientesAchados) {
      const login = String(c.login_pda ?? "").trim();
      const baseDiferente =
        login && login.toLowerCase() !== String(c.nome_empresa ?? "").toLowerCase();
      resultados.push({
        tipo: "cliente",
        id: c.client_uid as string,
        titulo: (c.nome_empresa as string) || "Cliente sem nome",
        subtitulo: `Customer Success${baseDiferente ? ` · base PDA ${login}` : ""} · sinaleira ${c.current_signal}`,
        to: `/empresas/${c.client_uid}`,
      });
    }

    return { resultados };
  });
