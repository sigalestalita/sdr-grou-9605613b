import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { interpretarComIa, type ContextoFiltro } from "@/lib/comercial/filtros-pipeline-nl";

/*
 * A frase do pipeline vira filtro estruturado.
 * O mesmo gateway das outras IAs do Compass (LOVABLE_API_KEY). Sem chave,
 * com erro ou com JSON inválido, o leitor local em filtros-pipeline-nl responde.
 */

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODELO = "google/gemini-2.5-flash";

const Pessoa = z.object({ id: z.string().min(1).max(80), nome: z.string().max(200) });
const Etapa = z.object({
  id: z.string().min(1).max(120),
  nome: z.string().max(200),
  kind: z.string().max(40),
});

const Entrada = z.object({
  frase: z.string().trim().min(2).max(500),
  executivos: z.array(Pessoa).max(300),
  etapas: z.array(Etapa).max(80),
  fontes: z.array(z.string().max(200)).max(150),
  meuId: z.string().max(80).nullable().optional(),
});

async function pedirAIa(pedido: string, key: string): Promise<string> {
  const res = await fetch(GATEWAY, {
    method: "POST",
    signal: AbortSignal.timeout(12_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODELO,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "Você traduz um pedido em português para filtros de um funil de vendas. Responda somente um objeto JSON, sem markdown. Temperaturas válidas: quente, morno, frio.",
        },
        { role: "user", content: pedido },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI gateway ${res.status}`);
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  return json.choices?.[0]?.message?.content ?? "";
}

export const interpretarFiltroDoPipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Entrada.parse(d))
  .handler(async ({ data }) => {
    const ctx: ContextoFiltro = {
      executivos: data.executivos,
      etapas: data.etapas,
      fontes: data.fontes,
      meuId: data.meuId ?? null,
    };
    const key = process.env.LOVABLE_API_KEY;
    return interpretarComIa(
      data.frase,
      ctx,
      new Date(),
      key ? (pedido) => pedirAIa(pedido, key) : undefined,
    );
  });
