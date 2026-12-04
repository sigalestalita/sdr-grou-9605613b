import type { Peca, Plano } from "./modelo";

/*
 * Visão geral do plano: quando cada peça sai, o fluxo da régua (quem recebe o
 * quê, depois de quê), o calendário do período e o que já dá para agendar.
 *
 * Tudo aqui é puro: a tela monta o fluxograma e o calendário, e o servidor usa
 * `disparosParaAgendar` para saber o que agendar nos motores que já existem
 * (e-mail marketing e campanhas de WhatsApp). O gerador não envia nada.
 */

/** Horário de Brasília (sem horário de verão desde 2019). */
export function momentoDaPeca(data: string, hora: string): string {
  return new Date(`${data}T${hora}:00-03:00`).toISOString();
}

export type PassoDoFluxo = {
  chave: string;
  canal: Peca["canal"] | "nutricao";
  data: string | null;
  hora: string | null;
  titulo: string;
  /** Quem recebe: nome do público, ou a regra (não abriu / clicou…). */
  para: string;
  /** Peça de que este passo depende (reengajar, tarefa, nutrição). */
  depende: string | null;
  nivel: number;
};

const CRITERIO: Record<string, string> = {
  nao_abriu: "quem não abriu",
  nao_clicou: "quem não clicou",
};
const GATILHO: Record<string, string> = {
  clicou: "quem clicou",
  abriu_2x: "quem abriu 2 vezes",
  respondeu_whatsapp_quero: "quem respondeu Quero no WhatsApp",
};
const PARA_TAREFA: Record<string, string> = {
  cs_responsavel: "CS responsável",
  comercial_responsavel: "comercial responsável",
};

export const ordemDaPeca = (a: Pick<Peca, "data" | "hora">, b: Pick<Peca, "data" | "hora">) =>
  `${a.data} ${a.hora}`.localeCompare(`${b.data} ${b.hora}`);

/**
 * Fluxo da régua em ordem de saída. Reengajamentos, tarefas e a nutrição
 * aparecem logo abaixo da peça de que dependem, um nível para dentro.
 */
export function fluxoDoPlano(
  plano: Plano,
  pessoas: Array<{ id: string; nome: string | null }> = [],
) {
  const nomes = Object.fromEntries(plano.publicos.map((p) => [p.chave, p.nome]));
  const pessoa = (id: string) => pessoas.find((p) => p.id === id)?.nome ?? "pessoa escolhida";
  const depende = (p: Peca) =>
    p.reengajar?.de ?? (p.canal === "tarefa" ? (p.referencia ?? null) : null);
  const passo = (p: Peca, nivel: number): PassoDoFluxo => ({
    chave: p.chave,
    canal: p.canal,
    data: p.data,
    hora: p.hora,
    titulo:
      (p.canal === "tarefa" ? p.titulo : p.assunto) ||
      p.objetivo_da_peca ||
      (p.canal === "whatsapp" ? "Mensagem de WhatsApp" : p.chave),
    para: p.reengajar
      ? `${CRITERIO[p.reengajar.criterio]} ${p.reengajar.de}`
      : p.canal === "tarefa"
        ? `${GATILHO[p.gatilho] ?? p.gatilho}${p.referencia ? ` em ${p.referencia}` : ""} → ${
            PARA_TAREFA[p.para] ?? pessoa(p.para)
          }`
        : p.publico
          ? (nomes[p.publico] ?? p.publico)
          : "sem público",
    depende: depende(p),
    nivel,
  });
  const regua = [...plano.regua].sort(ordemDaPeca);
  const chaves = new Set(regua.map((p) => p.chave));
  const filhos = (chave: string) => regua.filter((p) => depende(p) === chave);
  const saida: PassoDoFluxo[] = [];
  const vistos = new Set<string>();
  const visitar = (p: Peca, nivel: number) => {
    if (vistos.has(p.chave)) return;
    vistos.add(p.chave);
    saida.push(passo(p, nivel));
    const n = plano.nutricao;
    if (n && n.principal === p.chave) {
      let dias = n.dias;
      n.emails.forEach((e, i) => {
        if (i > 0) dias += e.dias;
        saida.push({
          chave: e.chave,
          canal: "nutricao",
          data: null,
          hora: null,
          titulo: e.assunto || `Nutrição ${i + 1}`,
          para: `quem clicou em ${p.chave}, ${dias} ${dias === 1 ? "dia" : "dias"} depois`,
          depende: p.chave,
          nivel: nivel + 1,
        });
      });
    }
    for (const f of filhos(p.chave)) visitar(f, nivel + 1);
  };
  for (const p of regua) {
    const d = depende(p);
    if (!d || !chaves.has(d)) visitar(p, 0);
  }
  for (const p of regua) visitar(p, 0); // ciclos ou referências soltas
  return saida;
}

export type DiaDoCalendario = {
  data: string;
  doMes: boolean;
  fimDeSemana: boolean;
  feriado: string | null;
  dentroDoPeriodo: boolean;
  pecas: Peca[];
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const somar = (d: string, dias: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + dias);
  return iso(x);
};

/**
 * Meses (semanas de domingo a sábado) que cobrem o período e todas as peças.
 * Sem período nem peças, devolve o mês de `hoje`.
 */
export function mesesDoCalendario(
  plano: Plano,
  inicio: string | null,
  fim: string | null,
  feriados: Array<{ data: string; nome: string }>,
  hoje: string,
) {
  const datas = [...plano.regua.map((p) => p.data), inicio, fim].filter((d): d is string => !!d);
  const primeiro = datas.length ? datas.reduce((a, b) => (a < b ? a : b)) : hoje;
  const ultimo = datas.length ? datas.reduce((a, b) => (a > b ? a : b)) : hoje;
  const meses: Array<{ mes: string; semanas: DiaDoCalendario[][] }> = [];
  let mes = `${primeiro.slice(0, 7)}-01`;
  const fimDoUltimo = ultimo.slice(0, 7);
  while (mes.slice(0, 7) <= fimDoUltimo && meses.length < 12) {
    const d1 = new Date(`${mes}T12:00:00Z`);
    let dia = somar(mes, -d1.getUTCDay());
    const semanas: DiaDoCalendario[][] = [];
    do {
      const semana: DiaDoCalendario[] = [];
      for (let i = 0; i < 7; i++) {
        const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
        semana.push({
          data: dia,
          doMes: dia.slice(0, 7) === mes.slice(0, 7),
          fimDeSemana: dow === 0 || dow === 6,
          feriado: feriados.find((f) => f.data === dia)?.nome ?? null,
          dentroDoPeriodo: (!inicio || dia >= inicio) && (!fim || dia <= fim),
          pecas: plano.regua.filter((p) => p.data === dia).sort(ordemDaPeca),
        });
        dia = somar(dia, 1);
      }
      semanas.push(semana);
    } while (dia.slice(0, 7) === mes.slice(0, 7));
    meses.push({ mes: mes.slice(0, 7), semanas });
    const prox = new Date(`${mes}T12:00:00Z`);
    prox.setUTCMonth(prox.getUTCMonth() + 1);
    mes = iso(prox);
  }
  return meses;
}

export type SituacaoDoDisparo = {
  /** id da campanha criada na publicação */
  id: string;
  status: string;
  agendada_para: string | null;
  /** WhatsApp: situação do template na Meta */
  template?: string | null;
};

export type Disparo = {
  chave: string;
  canal: "email" | "whatsapp";
  id: string | null;
  quando: string;
  status: string | null;
  agendada_para: string | null;
  /** o que fazer com este disparo ao clicar em "Agendar disparos" */
  acao: "agendar" | "reagendar" | "ok" | "pular";
  motivo: string;
};

const EDITAVEL = { email: ["rascunho", "agendada"], whatsapp: ["draft", "scheduled"] } as const;
const AGENDADO = { email: "agendada", whatsapp: "scheduled" } as const;

/**
 * O que acontece com cada peça de e-mail e WhatsApp ao agendar pela régua:
 * só campanhas ainda em rascunho (ou já agendadas, para acertar o horário),
 * e só para horários no futuro. Tarefas e nutrição saem pelas automações.
 */
export function disparosParaAgendar(
  plano: Plano,
  criados: {
    campanhas: Record<string, string>;
    whatsapp: Record<string, string>;
  },
  situacoes: Record<string, SituacaoDoDisparo>,
  agora: Date,
): Disparo[] {
  return [...plano.regua]
    .sort(ordemDaPeca)
    .filter((p): p is Peca & { canal: "email" | "whatsapp" } => p.canal !== "tarefa")
    .map((p) => {
      const canal = p.canal;
      const id = (canal === "email" ? criados.campanhas : criados.whatsapp)[p.chave] ?? null;
      const quando = momentoDaPeca(p.data, p.hora);
      const s = id ? situacoes[id] : undefined;
      const base = {
        chave: p.chave,
        canal,
        id,
        quando,
        status: s?.status ?? null,
        agendada_para: s?.agendada_para ?? null,
      };
      if (!id || !s) return { ...base, acao: "pular", motivo: "Ainda não publicada" } as const;
      if (!(EDITAVEL[canal] as readonly string[]).includes(s.status))
        return { ...base, acao: "pular", motivo: "Já saiu ou foi encerrada" } as const;
      if (new Date(quando).getTime() <= agora.getTime() + 60_000)
        return {
          ...base,
          acao: "pular",
          motivo: "Horário da régua já passou: ajuste a data ou dispare pela campanha",
        } as const;
      if (
        s.status === AGENDADO[canal] &&
        s.agendada_para &&
        new Date(s.agendada_para).getTime() === new Date(quando).getTime()
      )
        return { ...base, acao: "ok", motivo: "Agendada no horário da régua" } as const;
      const aviso =
        canal === "whatsapp" && s.template !== "approved"
          ? " (template ainda não aprovado na Meta: sai quando aprovar)"
          : "";
      return s.status === AGENDADO[canal]
        ? ({ ...base, acao: "reagendar", motivo: `Muda para o horário da régua${aviso}` } as const)
        : ({ ...base, acao: "agendar", motivo: `Agenda no horário da régua${aviso}` } as const);
    });
}
