/*
 * Modelos de mensagem do Playbook CS v4 como opções do card do Kanban
 * (reunião CS 04/12/2026: "tem as opções de tarefas pros contatos no
 * kanban?"). O texto vem do playbook (modelos-v4.gerado.ts); aqui ficam a
 * escolha do que sugerir para cada momento do cliente e o preenchimento dos
 * campos [Nome] e [Nome CS].
 */
import { MODELOS_V4 } from "./modelos-v4.gerado";

export type CanalDoModelo = "whatsapp" | "email" | "linkedin";
export type GrupoDoModelo =
  | "onboarding"
  | "masterclass"
  | "pos_masterclass"
  | "plataforma"
  | "retencao"
  | "rentabilizacao"
  | "cases"
  | "jornada_cruzada"
  | "reativacao";

export type ModeloDeContato = {
  id: string;
  grupo: GrupoDoModelo | string;
  titulo: string;
  canal: CanalDoModelo | string;
  assunto: string | null;
  texto: string;
};

export const MODELOS: ModeloDeContato[] = MODELOS_V4;

export const GRUPO_LABEL: Record<string, string> = {
  onboarding: "Onboarding (0 a 60 dias)",
  masterclass: "Convites de masterclass",
  pos_masterclass: "Depois da masterclass",
  plataforma: "Plataforma de CS",
  retencao: "Retenção (risco de cancelamento)",
  rentabilizacao: "Rentabilização (expandir o uso)",
  cases: "Cases e materiais",
  jornada_cruzada: "Jornada cruzada (funcionalidades sem custo)",
  reativacao: "Reativação (inativos)",
};

export type MomentoDoCliente = {
  cor: string;
  semanasNaCor: number;
  emCarencia: boolean;
  urgencia: string;
  tagUso: string | null;
  /** Mês do contrato (1 = primeiro). */
  mesDoContrato: number | null;
};

export type Sugestao = { modelo: ModeloDeContato; motivo: string };

const porId = new Map(MODELOS.map((m) => [m.id, m]));

/** Modelos indicados pelo Playbook v4 para o momento do cliente, na ordem de uso. */
export function modelosSugeridos(m: MomentoDoCliente): Sugestao[] {
  const out: Sugestao[] = [];
  const add = (motivo: string, ...ids: string[]) => {
    for (const id of ids) {
      const modelo = porId.get(id);
      if (modelo && !out.some((s) => s.modelo.id === id)) out.push({ modelo, motivo });
    }
  };
  const recrut = m.tagUso === "recrutamento" || m.tagUso === "ambos";
  const desenv = m.tagUso === "desenvolvimento" || m.tagUso === "ambos";
  const semTag = !recrut && !desenv;
  const cor = m.cor === "azul" ? "verde" : m.cor;

  if (m.emCarencia) {
    add(
      "Carência de 60 dias: onboarding, sem cobrar performance",
      "boas_vindas",
      "verificacao_login",
      "pos_certificacao",
      "biblioteca_cs",
    );
    return out;
  }
  if (cor === "vermelho") {
    const critico = m.urgencia === "crise" || m.urgencia === "estrategico" || m.semanasNaCor >= 12;
    add(
      "Vermelho: diagnosticar antes de oferecer (4 motivos)",
      "retencao_pesquisa",
      "retencao_op1",
      "retencao_op2",
      "retencao_op3",
      "retencao_op4",
    );
    add(
      "Vermelho: Masterclass de Relatórios mostra o que a plataforma resolve",
      "convite_mc_relatorios",
    );
    if (critico) add("Vermelho crítico (2+ meses)", "retencao_incentivo", "retencao_linkedin");
    if (m.urgencia === "estrategico") add("Encerrar o ciclo de tentativas", "retencao_breakup");
    if (recrut) add("Vermelho em recrutamento", "convite_mc_cargos");
    return out;
  }
  if (cor === "amarelo") {
    if (recrut || semTag) add("Amarelo: orientar o projeto (recrutamento)", "convite_mc_cargos");
    if (desenv || semTag) add("Amarelo: orientar o projeto (desenvolvimento)", "convite_mc_pdi");
    add("Amarelo: relatórios que o cliente ainda não explorou", "convite_mc_relatorios");
    if ((m.mesDoContrato ?? 0) >= 3) {
      if (semTag) add("Após 90 dias: definir a área de foco", "rent_pesquisa");
      add("Amarelo de 90 dias a 6 meses: cases + aprofundamento", "case_gerdau", "case_suzano");
    }
    add("Materiais de apoio", "biblioteca_cs");
    return out;
  }
  if (cor === "verde") {
    add(
      "Verde: relatórios avançados sem custo",
      "cruzada_combinado",
      "cruzada_tendencias",
      "cruzada_lider",
      "cruzada_competencias",
    );
    add("Verde: aprofundar com liderança", "convite_mc_360");
    if (semTag && (m.mesDoContrato ?? 0) >= 3) add("Definir a área de foco", "rent_pesquisa");
    if (recrut)
      add(
        "Verde em recrutamento: expandir",
        "rent_rec_cargos",
        "rent_rec_relatorios",
        "case_gerdau",
      );
    if (desenv)
      add(
        "Verde em desenvolvimento: expandir",
        "rent_dev_pdi",
        "rent_dev_relatorios",
        "case_origo",
      );
    add("Verde: cases como inspiração", "case_gerdau", "case_suzano", "case_origo", "material_nr1");
    return out;
  }
  // Preto (inativo) ou sem leitura depois da carência.
  add(
    "Sem uso: reativação",
    "reativacao_whatsapp",
    "reativacao_novidades",
    "reativacao_fup1",
    "reativacao_fup2",
  );
  add("Diagnóstico de uso (4 motivos)", "retencao_pesquisa");
  add("Encerrar o ciclo de tentativas", "reativacao_breakup");
  return out;
}

/** Troca [Nome], [Nome do Cliente] e [Nome CS] pelos nomes; os links ficam para o CS completar. */
export function preencherModelo(
  texto: string,
  { nome, cs }: { nome?: string | null; cs?: string | null },
): string {
  const primeiro = (s?: string | null) => (s ?? "").trim().split(/\s+/)[0] ?? "";
  let t = texto;
  const n = primeiro(nome);
  if (n) t = t.replace(/\[(nome|nome do cliente)\]/gi, n);
  const c = primeiro(cs);
  if (c) t = t.replace(/\[(nome cs|seu nome)\]/gi, c);
  return t;
}

/** Campos que ainda faltam completar (links etc.). */
export function camposEmAberto(texto: string): string[] {
  return [...new Set(texto.match(/\[[^\]]+\]/g) ?? [])];
}
