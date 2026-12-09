/*
 * O que guardar de cada chamada do Sales Coach (integration_logs, provider
 * "sales_coach"): a ação, a reunião (id, título, data, tipo, quem conduziu,
 * com quem foi), o negócio escolhido e, na resposta, quantas opções o Compass
 * devolveu. O texto da nota e os valores dos campos não entram: ficam na
 * própria reunião analisada.
 */

type Json = Record<string, unknown>;

const curto = (v: unknown, n = 200) => (typeof v === "string" ? v.slice(0, n) : null);

export function resumoDaChamada(body: Json): Json {
  const r = (body.reuniao && typeof body.reuniao === "object" ? body.reuniao : {}) as Json;
  const quem = (
    r.conduzida_por && typeof r.conduzida_por === "object" ? r.conduzida_por : {}
  ) as Json;
  const part = (r.participante && typeof r.participante === "object" ? r.participante : {}) as Json;
  const valores =
    body.valores && typeof body.valores === "object" && !Array.isArray(body.valores)
      ? Object.keys(body.valores as Json).slice(0, 30)
      : undefined;
  return {
    negocio: curto(body.id, 80),
    email: curto(body.email, 200),
    termo: curto(body.termo, 100),
    reuniao: {
      id: curto(r.id, 100),
      titulo: curto(r.titulo, 200),
      data: curto(r.data, 40),
      tipo: curto(r.tipo, 20),
      conduzida_por: curto(quem.email, 200) ?? curto(quem.nome, 120),
      participante: curto(part.email, 200) ?? curto(part.nome, 120),
    },
    ...(valores ? { campos: valores } : {}),
    ...(typeof body.texto === "string" ? { nota_tamanho: body.texto.length } : {}),
  };
}

export function resumoDaResposta(resposta: unknown): Json {
  const r = (resposta ?? {}) as Json;
  if (Array.isArray(r.negocios))
    return {
      opcoes: r.negocios.length,
      nomes: (r.negocios as Array<{ name?: string; status?: string }>)
        .slice(0, 8)
        .map((n) => `${n.name ?? "?"} (${n.status ?? "?"})`),
    };
  if (r.ja_registrada) return { ja_registrada: true };
  return {};
}
