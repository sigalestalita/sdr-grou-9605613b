/*
 * Acessos do site e do blog (grougp.com.br): Google Analytics 4 e Search
 * Console, só leitura. Mesma conta do painel do site (/gestao/acessos/).
 *
 * Usa a conta de serviço que o Compass já tem (secret GOOGLE_SERVICE_ACCOUNT_JSON,
 * a da agenda do CS), agindo em nome dela mesma (sem "sub"). Para funcionar:
 *  - no GA4: Admin → Acesso à propriedade → adicionar o e-mail da conta de
 *    serviço como Leitor; e o secret GA4_PROPERTY_ID com o número da propriedade;
 *  - no Search Console: Configurações → Usuários e permissões → adicionar o
 *    mesmo e-mail (permissão restrita basta). GSC_SITE é opcional
 *    (padrão sc-domain:grougp.com.br).
 */
import { chaveDaDelegacao } from "./delegacao.server";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ESCOPOS =
  "https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly";

const b64url = (bytes: Uint8Array | string) => {
  const bin =
    typeof bytes === "string"
      ? unescape(encodeURIComponent(bytes))
      : Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function pemParaDer(pem: string): ArrayBuffer {
  const corpo = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(corpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

let token: { valor: string; expira: number } | null = null;

export function contaDeServicoDoSite() {
  return chaveDaDelegacao()?.client_email ?? null;
}

async function tokenDoGoogle(): Promise<string> {
  if (token && token.expira > Date.now() + 60_000) return token.valor;
  const chave = chaveDaDelegacao();
  if (!chave)
    throw new Error(
      "Falta configurar a conta de serviço do Google (secret GOOGLE_SERVICE_ACCOUNT_JSON)",
    );
  const iat = Math.floor(Date.now() / 1000);
  const cab = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = b64url(
    JSON.stringify({
      iss: chave.client_email,
      scope: ESCOPOS,
      aud: TOKEN_URL,
      iat,
      exp: iat + 3600,
    }),
  );
  const k = await crypto.subtle.importKey(
    "pkcs8",
    pemParaDer(chave.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    k,
    new TextEncoder().encode(`${cab}.${corpo}`),
  );
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`,
    }),
  });
  const j = (await r.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!r.ok || !j.access_token)
    throw new Error(`O Google recusou a conta de serviço: ${j.error_description ?? r.status}`);
  token = { valor: j.access_token, expira: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

async function pedirJson(url: string, init: RequestInit, quem: string) {
  const r = await fetch(url, init);
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const e = j.error as string | { message?: string } | undefined;
    const msg = typeof e === "string" ? e : e?.message;
    throw new Error(`${quem}: ${msg ?? `erro ${r.status}`}`);
  }
  return j;
}

const n = (v: unknown) => (v == null || v === "" ? 0 : Number(v) || 0);
type Relatorio = {
  dimensionHeaders?: Array<{ name: string }>;
  metricHeaders?: Array<{ name: string }>;
  rows?: Array<{
    dimensionValues?: Array<{ value?: string }>;
    metricValues?: Array<{ value?: string }>;
  }>;
};
function linhasGA(r: Relatorio | undefined): Array<Record<string, string | number>> {
  const dims = (r?.dimensionHeaders ?? []).map((h) => h.name);
  const mets = (r?.metricHeaders ?? []).map((h) => h.name);
  return (r?.rows ?? []).map((row) => {
    const o: Record<string, string | number> = {};
    dims.forEach((d, i) => (o[d] = row.dimensionValues?.[i]?.value ?? ""));
    mets.forEach((m, i) => (o[m] = n(row.metricValues?.[i]?.value)));
    return o;
  });
}
const dataGA = (d: string) =>
  /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d;

export const FONTE_IA =
  /chatgpt|openai|perplexity|gemini|bard|copilot|claude\.ai|anthropic|you\.com|phind|deepseek|meta\.ai/i;
const CANAIS: Record<string, string> = {
  "Organic Search": "Busca orgânica",
  Direct: "Acesso direto",
  Referral: "Outros sites",
  "Organic Social": "Redes sociais",
  "Paid Social": "Anúncios em redes",
  "Paid Search": "Anúncios no Google",
  Email: "E-mail",
  Unassigned: "Não identificado",
  "Organic Video": "Vídeo",
  Display: "Display",
  "Cross-network": "Várias redes",
  "Paid Other": "Outros anúncios",
};

/** Post do blog pelo caminho: /blog/<slug>/ (sem listagens, categorias e admin). */
export function slugDoBlog(caminho: string): string | null {
  const m = caminho.match(/^\/blog\/([^/?#]+)\/?$/);
  if (!m) return null;
  if (["categoria", "admin", "page"].includes(m[1])) return null;
  return m[1];
}

export async function analyticsDoSite(de: string, ate: string) {
  const prop = (process.env.GA4_PROPERTY_ID ?? "").replace(/\D/g, "");
  if (!prop)
    throw new Error("Falta configurar a propriedade do Google Analytics (secret GA4_PROPERTY_ID)");
  const t = await tokenDoGoogle();
  const datas = [{ startDate: de, endDate: ate }];
  const j = (await pedirJson(
    `https://analyticsdata.googleapis.com/v1beta/properties/${prop}:batchRunReports`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: [
          {
            dateRanges: datas,
            dimensions: [{ name: "date" }],
            metrics: [{ name: "sessions" }, { name: "totalUsers" }, { name: "screenPageViews" }],
            limit: 1000,
          },
          {
            dateRanges: datas,
            dimensions: [{ name: "sessionDefaultChannelGroup" }],
            metrics: [{ name: "sessions" }],
            limit: 50,
          },
          {
            dateRanges: datas,
            dimensions: [{ name: "sessionSource" }],
            metrics: [{ name: "sessions" }],
            limit: 250,
            orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          },
          {
            dateRanges: datas,
            dimensions: [{ name: "pagePath" }],
            metrics: [
              { name: "screenPageViews" },
              { name: "totalUsers" },
              { name: "userEngagementDuration" },
            ],
            limit: 500,
            orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
          },
          {
            dateRanges: datas,
            dimensions: [{ name: "landingPage" }],
            metrics: [{ name: "sessions" }, { name: "keyEvents" }],
            limit: 500,
            orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
          },
        ],
      }),
    },
    "Google Analytics",
  )) as { reports?: Relatorio[] };
  const [dia, canal, fonte, pagina, entrada] = (j.reports ?? []).map(linhasGA);
  const porDia = (dia ?? [])
    .map((r) => ({
      data: dataGA(String(r.date)),
      visitas: n(r.sessions),
      pessoas: n(r.totalUsers),
      paginas: n(r.screenPageViews),
    }))
    .sort((a, b) => a.data.localeCompare(b.data));
  const canais = (canal ?? [])
    .map((r) => ({
      canal:
        CANAIS[String(r.sessionDefaultChannelGroup)] ??
        String(r.sessionDefaultChannelGroup || "Não identificado"),
      visitas: n(r.sessions),
    }))
    .sort((a, b) => b.visitas - a.visitas);
  const fontesIa = (fonte ?? [])
    .filter((r) => FONTE_IA.test(String(r.sessionSource)))
    .map((r) => ({ fonte: String(r.sessionSource), visitas: n(r.sessions) }))
    .sort((a, b) => b.visitas - a.visitas);
  const paginas = (pagina ?? []).map((r) => ({
    pagina: String(r.pagePath),
    visualizacoes: n(r.screenPageViews),
    pessoas: n(r.totalUsers),
    tempoMedio: n(r.totalUsers) ? Math.round(n(r.userEngagementDuration) / n(r.totalUsers)) : 0,
  }));
  const entradas = new Map(
    (entrada ?? []).map((r) => [
      String(r.landingPage).replace(/\?.*$/, ""),
      { visitas: n(r.sessions), conversoes: n(r.keyEvents) },
    ]),
  );
  const total = {
    visitas: porDia.reduce((s, d) => s + d.visitas, 0),
    pessoas: porDia.reduce((s, d) => s + d.pessoas, 0),
    paginas: porDia.reduce((s, d) => s + d.paginas, 0),
  };
  return {
    porDia,
    canais,
    ia: { visitas: fontesIa.reduce((s, f) => s + f.visitas, 0), fontes: fontesIa },
    paginas,
    entradas,
    total,
  };
}

export async function buscasDoGoogle(de: string, ate: string) {
  const site = encodeURIComponent(process.env.GSC_SITE?.trim() || "sc-domain:grougp.com.br");
  const t = await tokenDoGoogle();
  const pedir = (dimensions: string[], rowLimit: number) =>
    pedirJson(
      `https://searchconsole.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
        body: JSON.stringify({ startDate: de, endDate: ate, dimensions, rowLimit }),
      },
      "Search Console",
    ).then(
      (j) =>
        (j.rows ?? []) as Array<{
          keys?: string[];
          clicks?: number;
          impressions?: number;
          position?: number;
        }>,
    );
  const [dias, buscas, paginas] = await Promise.all([
    pedir(["date"], 1000),
    pedir(["query"], 50),
    pedir(["page"], 500),
  ]);
  const linha = (r: { clicks?: number; impressions?: number; position?: number }) => ({
    cliques: n(r.clicks),
    aparicoes: n(r.impressions),
    posicao: Math.round(n(r.position) * 10) / 10,
  });
  const porDia = dias
    .map((r) => ({ data: r.keys?.[0] ?? "", ...linha(r) }))
    .sort((a, b) => a.data.localeCompare(b.data));
  const aparicoes = porDia.reduce((s, d) => s + d.aparicoes, 0);
  return {
    porDia,
    buscas: buscas.map((r) => ({ busca: r.keys?.[0] ?? "", ...linha(r) })),
    paginas: paginas.map((r) => ({ pagina: r.keys?.[0] ?? "", ...linha(r) })),
    total: {
      cliques: porDia.reduce((s, d) => s + d.cliques, 0),
      aparicoes,
      posicao: aparicoes
        ? Math.round(
            (dias.reduce((s, r) => s + n(r.position) * n(r.impressions), 0) / aparicoes) * 10,
          ) / 10
        : null,
    },
  };
}
