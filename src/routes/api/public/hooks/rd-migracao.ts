import { createFileRoute } from "@tanstack/react-router";

/**
 * Migração do RD conduzida de fora do navegador (mesmo token dos demais hooks
 * do CS). Cada chamada é uma fatia curta, como as da tela Migração do RD:
 *   { acao: "contagens" }                                   → staging rd_*
 *   { acao: "espelho", resource, order?, direction?, q?, from?, to? }
 *   { acao: "espelho", resource: "deals", next?, pages? }
 *   { acao: "historico", fase: "activities" | "tasks", pagina, paginas?, concluidas? }
 *   { acao: "marketing", linhas: [...] }   → base de marketing (até 500 por vez)
 *   { acao: "rdm_segmentacoes" }                             → segmentações da API do RD Marketing
 *   { acao: "rdm_uuids", segmentacaoId, pagina, paginas? }   → liga uuid do RD aos leads
 *   { acao: "rdm_eventos", limite? }                         → conversões e oportunidades
 *   { acao: "bruto", fonte: "crm"|"mkt", caminho, params?, pagina?, paginas?, paginado?, cursor? }
 *                                                            → resposta crua do RD no bucket rd-backup
 *   { acao: "bruto_detalhes", pasta, modelo, destino, arquivo, arquivos } → detalhe item a item
 *   { acao: "bruto_eventos", arquivo, arquivos, desde }  → eventos inteiros do Marketing
 *   { acao: "bruto_tabela", tabela, pagina, paginas }        → tabela rd_* em arquivos
 *   { acao: "bruto_lista", pastas }                          → links de download por 1 hora
 * A transformação já tem o hook transform-rd (offset/limit).
 */
export const Route = createFileRoute("/api/public/hooks/rd-migracao")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const token =
          url.searchParams.get("token") ?? request.headers.get("x-cs-inbound-token") ?? "";
        const { getInboundToken } = await import("@/lib/cs/integrations.server");
        const expected = await getInboundToken(false);
        if (!expected || token !== expected) return new Response("Unauthorized", { status: 401 });
        let body: Record<string, unknown> = {};
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "JSON inválido" }, { status: 400 });
        }
        try {
          if (body.acao === "contagens") {
            const { mirrorCounts } = await import("@/lib/rd/rd-mirror.server");
            return Response.json({ ok: true, counts: await mirrorCounts() });
          }
          if (body.acao === "espelho") {
            const { mirrorSlice } = await import("@/lib/rd/rd-mirror.server");
            const { acao: _a, ...slice } = body;
            return Response.json({ ok: true, ...(await mirrorSlice(slice as never)) });
          }
          if (body.acao === "historico") {
            const { importarPaginasDoHistoricoRd } = await import("@/lib/rd/historico.server");
            const fase = body.fase === "tasks" ? "tasks" : "activities";
            const pagina = Math.max(1, Math.min(1000, Number(body.pagina) || 1));
            const paginas = Math.max(1, Math.min(10, Number(body.paginas) || 5));
            const concluidas =
              body.concluidas === "true" || body.concluidas === "false"
                ? body.concluidas
                : undefined;
            return Response.json({
              ok: true,
              ...(await importarPaginasDoHistoricoRd({ fase, pagina, paginas, concluidas })),
            });
          }
          if (body.acao === "marketing") {
            const { z } = await import("zod");
            const { LinhaSchema } = await import("@/lib/rd-marketing.functions");
            const linhas = z.array(LinhaSchema).min(1).max(500).parse(body.linhas);
            const { importarLeadsDeMarketing } = await import("@/lib/rd/marketing.server");
            return Response.json({ ok: true, ...(await importarLeadsDeMarketing(linhas)) });
          }
          if (body.acao === "bruto") {
            const { z } = await import("zod");
            const pedido = z
              .object({
                fonte: z.enum(["crm", "mkt"]),
                caminho: z.string().max(200),
                params: z.record(z.string(), z.string().max(200)).optional(),
                pagina: z.number().int().min(1).max(5000).optional(),
                paginas: z.number().int().min(1).max(25).optional(),
                paginado: z.boolean().optional(),
                cursor: z.string().max(500).nullable().optional(),
              })
              .parse(body);
            const { copiarPaginasBrutas } = await import("@/lib/rd/copia-bruta.server");
            return Response.json({ ok: true, ...(await copiarPaginasBrutas(pedido)) });
          }
          if (body.acao === "bruto_detalhes") {
            const { z } = await import("zod");
            const pasta = z.string().regex(/^[A-Za-z0-9_/-]{3,150}$/);
            const pedido = z
              .object({
                pasta,
                destino: pasta,
                modelo: z.string().max(200),
                arquivo: z.number().int().min(0),
                arquivos: z.number().int().min(1).max(50),
              })
              .parse(body);
            const { copiarDetalhesDoMarketing } = await import("@/lib/rd/copia-bruta.server");
            return Response.json({ ok: true, ...(await copiarDetalhesDoMarketing(pedido)) });
          }
          if (body.acao === "bruto_eventos") {
            const { copiarEventosBrutos } = await import("@/lib/rd/copia-bruta.server");
            return Response.json({
              ok: true,
              ...(await copiarEventosBrutos({
                arquivo: Math.max(0, Number(body.arquivo) || 0),
                arquivos: Math.max(1, Math.min(600, Number(body.arquivos) || 20)),
                desde: /^\d{4}-\d{2}-\d{2}$/.test(String(body.desde))
                  ? String(body.desde)
                  : "2026-01-01",
              })),
            });
          }
          if (body.acao === "bruto_tabela") {
            const { exportarTabela } = await import("@/lib/rd/copia-bruta.server");
            return Response.json({
              ok: true,
              ...(await exportarTabela({
                tabela: String(body.tabela ?? ""),
                pagina: Math.max(1, Number(body.pagina) || 1),
                paginas: Math.max(1, Math.min(20, Number(body.paginas) || 10)),
              })),
            });
          }
          if (body.acao === "bruto_lista") {
            const { listaDeDownload } = await import("@/lib/rd/copia-bruta.server");
            const pastas = (Array.isArray(body.pastas) ? body.pastas : []).map(String).slice(0, 60);
            return Response.json({ ok: true, ...(await listaDeDownload(pastas)) });
          }
          if (body.acao === "rdm_segmentacoes") {
            const { listarSegmentacoes } = await import("@/lib/rd/marketing-historico.server");
            return Response.json({ ok: true, segmentacoes: await listarSegmentacoes() });
          }
          if (body.acao === "rdm_uuids") {
            const { ligarUuids } = await import("@/lib/rd/marketing-historico.server");
            return Response.json({
              ok: true,
              ...(await ligarUuids({
                segmentacaoId: String(body.segmentacaoId ?? ""),
                pagina: Math.max(1, Number(body.pagina) || 1),
                paginas: Math.max(1, Math.min(20, Number(body.paginas) || 8)),
              })),
            });
          }
          if (body.acao === "rdm_eventos") {
            const { importarEventos } = await import("@/lib/rd/marketing-historico.server");
            return Response.json({
              ok: true,
              ...(await importarEventos({
                limite: Math.max(1, Math.min(200, Number(body.limite) || 60)),
              })),
            });
          }
          return Response.json({ ok: false, error: "acao desconhecida" }, { status: 400 });
        } catch (e) {
          return Response.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
          );
        }
      },
    },
  },
});
