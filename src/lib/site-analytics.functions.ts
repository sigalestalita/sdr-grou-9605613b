import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * Página "Site e blog": acessos do grougp.com.br (GA4) e buscas no Google
 * (Search Console), com o recorte de cada post do blog. Cada parte carrega
 * sozinha: se uma falhar ou faltar configurar, as outras aparecem.
 */
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const cache = new Map<string, { em: number; dados: unknown }>();

type Parte<T> = ({ ok: true } & T) | { ok: false; erro: string; configurar: boolean };
async function parte<T extends object>(f: () => Promise<T>): Promise<Parte<T>> {
  try {
    return { ok: true, ...(await f()) };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      erro,
      configurar: /Falta configurar|recusou a conta|permission|PERMISSION|403/.test(erro),
    };
  }
}

export const getSiteEBlog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        de: z.string().regex(DATA),
        ate: z.string().regex(DATA),
        atualizar: z.boolean().optional(),
      })
      .refine((v) => v.de <= v.ate, "A data inicial é depois da final")
      .parse(d),
  )
  .handler(async ({ data }) => {
    const chave = `${data.de}|${data.ate}`;
    const guardado = cache.get(chave);
    if (guardado && !data.atualizar && Date.now() - guardado.em < 10 * 60_000)
      return guardado.dados as never;

    const g = await import("@/lib/google/site-analytics.server");
    const [site, google] = await Promise.all([
      parte(async () => {
        const s = await g.analyticsDoSite(data.de, data.ate);
        return { ...s, entradas: Object.fromEntries(s.entradas) };
      }),
      parte(() => g.buscasDoGoogle(data.de, data.ate)),
    ]);

    // Blog: um post por linha, juntando o GA (visualizações, pessoas, tempo,
    // conversões de quem entrou pelo post) e o Search Console (cliques, aparições).
    type Post = {
      slug: string;
      caminho: string;
      visualizacoes: number;
      pessoas: number;
      tempoMedio: number;
      entradas: number;
      conversoes: number;
      cliques: number;
      aparicoes: number;
      posicao: number | null;
    };
    const posts = new Map<string, Post>();
    const post = (slug: string): Post => {
      let p = posts.get(slug);
      if (!p) {
        p = {
          slug,
          caminho: `/blog/${slug}/`,
          visualizacoes: 0,
          pessoas: 0,
          tempoMedio: 0,
          entradas: 0,
          conversoes: 0,
          cliques: 0,
          aparicoes: 0,
          posicao: null,
        };
        posts.set(slug, p);
      }
      return p;
    };
    if (site.ok) {
      for (const pg of site.paginas) {
        const s = g.slugDoBlog(pg.pagina.replace(/\?.*$/, ""));
        if (!s) continue;
        const p = post(s);
        p.visualizacoes += pg.visualizacoes;
        p.pessoas += pg.pessoas;
        p.tempoMedio = Math.max(p.tempoMedio, pg.tempoMedio);
      }
      for (const [caminho, e] of Object.entries(site.entradas)) {
        const s = g.slugDoBlog(caminho);
        if (!s) continue;
        const p = post(s);
        p.entradas += e.visitas;
        p.conversoes += e.conversoes;
      }
    }
    if (google.ok) {
      for (const pg of google.paginas) {
        let caminho = pg.pagina;
        try {
          caminho = new URL(pg.pagina).pathname;
        } catch {
          /* já é caminho */
        }
        const s = g.slugDoBlog(caminho);
        if (!s) continue;
        const p = post(s);
        p.cliques += pg.cliques;
        p.aparicoes += pg.aparicoes;
        p.posicao = pg.posicao;
      }
    }
    const blog = [...posts.values()].sort(
      (a, b) => b.visualizacoes + b.cliques - (a.visualizacoes + a.cliques),
    );

    const dados = {
      periodo: { de: data.de, ate: data.ate },
      atualizado: new Date().toISOString(),
      contaDeServico: g.contaDeServicoDoSite(),
      site: site.ok ? { ...site, paginas: site.paginas.slice(0, 30), entradas: undefined } : site,
      google,
      blog: {
        posts: blog,
        total: {
          posts: blog.length,
          visualizacoes: blog.reduce((s, p) => s + p.visualizacoes, 0),
          cliques: blog.reduce((s, p) => s + p.cliques, 0),
          conversoes: blog.reduce((s, p) => s + p.conversoes, 0),
        },
      },
    };
    if (site.ok || google.ok) cache.set(chave, { em: Date.now(), dados });
    if (cache.size > 40) cache.delete(cache.keys().next().value as string);
    return dados;
  });
