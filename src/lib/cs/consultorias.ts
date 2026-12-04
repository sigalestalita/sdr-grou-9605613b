/*
 * Consultorias (aba Consultorias do CS): o que se acompanha é o vencimento.
 *
 * Data de vencimento, nesta ordem:
 *  1. a da ficha marcada à mão (provenance 'manual');
 *  2. a da Sinaleira mais recente: "Data de expiração dos créditos" ou, sem
 *     ela (conta de créditos avulsos, o caso das consultorias), "Data
 *     Expiracao da Conta";
 *  3. a da ficha, de outra origem (RD, importação).
 * Uma data da ficha que já venceu, quando a Sinaleira mostra uma mais nova,
 * perde para a Sinaleira (136 consultorias tinham 15/12/2025 vindo do RD).
 */
import { dataDaPlanilha } from "./sinaleira-painel";

export type OrigemDaData = "manual" | "sinaleira" | "ficha";

export function vencimentoDaConsultoria(
  ficha: { data: string | null; origem: string | null },
  sinaleira: { expCreditos?: unknown; expConta?: unknown } | null,
  hoje: string,
): { data: string | null; origem: OrigemDaData | null } {
  const daFicha = ficha.data?.slice(0, 10) ?? null;
  if (daFicha && ficha.origem === "manual") return { data: daFicha, origem: "manual" };
  const daSinaleira =
    dataDaPlanilha(sinaleira?.expCreditos) ?? dataDaPlanilha(sinaleira?.expConta) ?? null;
  if (daSinaleira && (!daFicha || daFicha < hoje || ficha.origem === "planilha"))
    return { data: daSinaleira, origem: "sinaleira" };
  if (daFicha) return { data: daFicha, origem: "ficha" };
  return { data: daSinaleira, origem: daSinaleira ? "sinaleira" : null };
}

export const FAIXAS_DA_CONSULTORIA = [
  {
    id: "vencida",
    rotulo: "Venceram nos últimos 90 dias",
    sub: "Passaram da data e seguem ativas: renovar ou encerrar.",
  },
  { id: "ate30", rotulo: "Vencem em até 30 dias", sub: "Hora de abrir a conversa de renovação." },
  { id: "ate90", rotulo: "Vencem em 31 a 90 dias", sub: "Preparar a renovação." },
  { id: "depois", rotulo: "Vencem depois de 90 dias", sub: "Em dia." },
  {
    id: "vencida_antiga",
    rotulo: "Venceram há mais de 90 dias",
    sub: "Provavelmente inativas: confirmar e encerrar a ficha, ou corrigir a data.",
  },
  { id: "sem_data", rotulo: "Sem data de vencimento", sub: "Cadastre a data na ficha da empresa." },
] as const;
export type FaixaDaConsultoria = (typeof FAIXAS_DA_CONSULTORIA)[number]["id"];

export function diasAte(data: string, hoje: string): number {
  return Math.round((Date.parse(`${data}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000);
}

export function faixaDaConsultoria(data: string | null, hoje: string): FaixaDaConsultoria {
  if (!data) return "sem_data";
  const d = diasAte(data, hoje);
  if (d < -90) return "vencida_antiga";
  if (d < 0) return "vencida";
  if (d <= 30) return "ate30";
  if (d <= 90) return "ate90";
  return "depois";
}
