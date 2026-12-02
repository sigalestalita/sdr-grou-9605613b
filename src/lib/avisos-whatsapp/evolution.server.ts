/*
 * Cliente mínimo da Evolution API v2 (número de avisos internos).
 * URL e chave só no servidor: Secrets EVOLUTION_API_URL e EVOLUTION_API_KEY.
 */

export type EstadoEvolution =
  | "nao_configurado"
  | "sem_instancia"
  | "desconectado"
  | "conectando"
  | "conectado"
  | "erro";

function credenciais() {
  const url = (process.env.EVOLUTION_API_URL ?? "").replace(/\/+$/, "");
  const chave = process.env.EVOLUTION_API_KEY ?? "";
  return url && chave ? { url, chave } : null;
}

export const evolutionConfigurada = () => credenciais() !== null;

async function chamar(metodo: "GET" | "POST" | "DELETE", caminho: string, corpo?: unknown) {
  const c = credenciais();
  if (!c)
    throw new Error(
      "Evolution API não configurada (Secrets EVOLUTION_API_URL e EVOLUTION_API_KEY)",
    );
  const res = await fetch(`${c.url}${caminho}`, {
    method: metodo,
    headers: { apikey: c.chave, "Content-Type": "application/json", Accept: "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(30_000),
  });
  const texto = await res.text();
  let json: unknown = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = { bruto: texto.slice(0, 300) };
  }
  return { ok: res.ok, status: res.status, json: json as Record<string, unknown> | null };
}

const msgDeErro = (r: { status: number; json: Record<string, unknown> | null }) => {
  const j = r.json as {
    response?: { message?: unknown };
    message?: unknown;
    error?: unknown;
  } | null;
  const m = j?.response?.message ?? j?.message ?? j?.error ?? "";
  return `Evolution ${r.status}: ${(Array.isArray(m) ? m.join("; ") : String(m)).slice(0, 200)}`;
};

/** Estado da conexão do número (open = conectado). */
export async function estadoDaInstancia(
  instancia: string,
): Promise<{ estado: EstadoEvolution; detalhe?: string }> {
  if (!credenciais()) return { estado: "nao_configurado" };
  try {
    const r = await chamar("GET", `/instance/connectionState/${encodeURIComponent(instancia)}`);
    if (r.status === 404) return { estado: "sem_instancia" };
    if (!r.ok) return { estado: "erro", detalhe: msgDeErro(r) };
    const s = String(
      (r.json?.instance as { state?: string } | undefined)?.state ?? r.json?.state ?? "",
    );
    if (s === "open") return { estado: "conectado" };
    if (s === "connecting") return { estado: "conectando" };
    return { estado: "desconectado" };
  } catch (e) {
    return { estado: "erro", detalhe: e instanceof Error ? e.message : String(e) };
  }
}

/** Cria a instância se faltar e devolve o QR code (imagem base64) para escanear. */
export async function qrCodeParaConectar(
  instancia: string,
): Promise<{ qr: string | null; codigo: string | null }> {
  const atual = await estadoDaInstancia(instancia);
  if (atual.estado === "sem_instancia") {
    const r = await chamar("POST", "/instance/create", {
      instanceName: instancia,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
    });
    if (!r.ok) throw new Error(msgDeErro(r));
    const q = r.json?.qrcode as { base64?: string; pairingCode?: string } | undefined;
    if (q?.base64) return { qr: q.base64, codigo: q.pairingCode ?? null };
  } else if (atual.estado === "conectado") {
    return { qr: null, codigo: null };
  } else if (atual.estado === "erro" || atual.estado === "nao_configurado") {
    throw new Error(atual.detalhe ?? "Evolution API não configurada");
  }
  const r = await chamar("GET", `/instance/connect/${encodeURIComponent(instancia)}`);
  if (!r.ok) throw new Error(msgDeErro(r));
  return {
    qr: (r.json?.base64 as string | undefined) ?? null,
    codigo: (r.json?.pairingCode as string | undefined) ?? null,
  };
}

export async function desconectar(instancia: string) {
  const r = await chamar("DELETE", `/instance/logout/${encodeURIComponent(instancia)}`);
  if (!r.ok && r.status !== 404) throw new Error(msgDeErro(r));
}

/** Envia texto para um número (só dígitos, com 55). */
export async function enviarTexto(instancia: string, numero: string, texto: string) {
  const r = await chamar("POST", `/message/sendText/${encodeURIComponent(instancia)}`, {
    number: numero,
    text: texto,
  });
  if (!r.ok) throw new Error(msgDeErro(r));
  const key = r.json?.key as { id?: string } | undefined;
  return { id: key?.id ?? null };
}
