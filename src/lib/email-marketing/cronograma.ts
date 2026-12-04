/*
 * Cronograma do e-mail marketing: o que já saiu, o que vai sair e se a base
 * está cansando. Regras puras; o servidor (email-cronograma.functions.ts)
 * só junta os dados.
 *
 * Referências usadas nas dicas (boas práticas de e-mail B2B, ajustáveis
 * aqui): até 2 e-mails por contato por semana; descadastro acima de 0,5% por
 * envio e falha acima de 2% pedem atenção; queda de abertura de 20% ou mais
 * frente às semanas anteriores é sinal de cansaço.
 */

export const LIMITES = {
  porSemanaPorContato: 2,
  descadastroAtencao: 0.003,
  descadastroAlerta: 0.005,
  falhaAlerta: 0.02,
  quedaDeAbertura: 0.2,
  campanhasNoDia: 2,
  /** Público que recebeu e-mail nos N dias antes do disparo agendado. */
  diasRecentes: 7,
  recenteAtencao: 0.3,
} as const;

export type EnvioLeve = {
  email: string;
  /** dia do envio em São Paulo (AAAA-MM-DD) */
  dia: string;
  campanha_id: string | null;
  automacao_id: string | null;
  status: string;
  aberto: boolean;
  clicado: boolean;
  descadastrou: boolean;
};

export const diaSP = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export const somarDias = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const saiu = (e: EnvioLeve) => e.status === "enviado";

export type Taxas = {
  enviados: number;
  contatos: number;
  aberturas: number;
  cliques: number;
  descadastros: number;
  falhas: number;
};

export function taxas(envios: EnvioLeve[]): Taxas {
  const ok = envios.filter(saiu);
  return {
    enviados: ok.length,
    contatos: new Set(ok.map((e) => e.email)).size,
    aberturas: ok.filter((e) => e.aberto).length,
    cliques: ok.filter((e) => e.clicado).length,
    descadastros: ok.filter((e) => e.descadastrou).length,
    falhas: envios.filter((e) => e.status === "falhou").length,
  };
}

/** E-mails que saíram por dia, separando campanhas e automações. */
export function volumePorDia(envios: EnvioLeve[]) {
  const m = new Map<string, { total: number; automacoes: number }>();
  for (const e of envios) {
    if (!saiu(e)) continue;
    const v = m.get(e.dia) ?? { total: 0, automacoes: 0 };
    v.total++;
    if (!e.campanha_id) v.automacoes++;
    m.set(e.dia, v);
  }
  return m;
}

/**
 * Quantos contatos receberam 1, 2, 3 ou 4+ e-mails na janela que termina em
 * `hoje`, e quantos receberam 3+ sem abrir nenhum.
 */
export function frequenciaPorContato(envios: EnvioLeve[], hoje: string, dias: number) {
  const desde = somarDias(hoje, -(dias - 1));
  const porContato = new Map<string, { n: number; abriu: boolean }>();
  for (const e of envios) {
    if (!saiu(e) || e.dia < desde || e.dia > hoje) continue;
    const c = porContato.get(e.email) ?? { n: 0, abriu: false };
    c.n++;
    c.abriu ||= e.aberto;
    porContato.set(e.email, c);
  }
  const faixas = { um: 0, dois: 0, tres: 0, quatroMais: 0 };
  let semAbrir = 0;
  for (const c of porContato.values()) {
    if (c.n === 1) faixas.um++;
    else if (c.n === 2) faixas.dois++;
    else if (c.n === 3) faixas.tres++;
    else faixas.quatroMais++;
    if (c.n >= 3 && !c.abriu) semAbrir++;
  }
  return { dias, contatos: porContato.size, faixas, semAbrir };
}

/** Semanas (segunda a domingo) com volume e taxas, da mais antiga à atual. */
export function metricasPorSemana(envios: EnvioLeve[], hoje: string, semanas = 8) {
  const segunda = (dia: string) => {
    const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
    return somarDias(dia, -((dow + 6) % 7));
  };
  const atual = segunda(hoje);
  const inicios = Array.from({ length: semanas }, (_, i) =>
    somarDias(atual, -7 * (semanas - 1 - i)),
  );
  return inicios.map((inicio) => {
    const fim = somarDias(inicio, 6);
    const t = taxas(envios.filter((e) => e.dia >= inicio && e.dia <= fim));
    return { inicio, fim, ...t };
  });
}

export type Disparo = {
  id: string;
  nome: string;
  /** enviada | enviando | agendada | pausada | planejada | automacao */
  situacao: string;
  /** a base (segmentação ou público do plano) que recebe; reengajamento herda a da origem */
  base: { id: string; nome: string } | null;
  dia: string;
  hora: string | null;
  /** público estimado (agendada/planejada) ou destinatários (enviada) */
  publico: number | null;
  /** parte do público que recebeu e-mail nos 7 dias anteriores */
  recentes: number | null;
  link: { tipo: "campanha" | "plano" | "automacao"; id: string };
};

const JA_SAIU = new Set(["enviada", "enviando", "pausada", "automacao"]);

/**
 * Quantas vezes cada base recebeu disparo nos últimos `dias` dias, o menor
 * intervalo entre dois disparos para ela e o próximo previsto.
 */
export function resumoDasBases(disparos: Disparo[], hoje: string, dias = 30) {
  const desde = somarDias(hoje, -(dias - 1));
  const m = new Map<string, { id: string; nome: string; dias: string[]; proximos: string[] }>();
  for (const d of disparos) {
    if (!d.base) continue;
    const b = m.get(d.base.id) ?? { id: d.base.id, nome: d.base.nome, dias: [], proximos: [] };
    if (JA_SAIU.has(d.situacao) && d.dia >= desde && d.dia <= hoje) b.dias.push(d.dia);
    else if (!JA_SAIU.has(d.situacao) && d.dia >= hoje) b.proximos.push(d.dia);
    m.set(d.base.id, b);
  }
  const entre = (a: string, b: string) =>
    Math.round(
      (new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86400000,
    );
  return [...m.values()]
    .filter((b) => b.dias.length || b.proximos.length)
    .map((b) => {
      const todos = [...b.dias, ...b.proximos].sort();
      const intervalos = todos.slice(1).map((d, i) => entre(todos[i], d));
      return {
        id: b.id,
        nome: b.nome,
        disparos: b.dias.length,
        ultimo: b.dias.sort().at(-1) ?? null,
        proximo: b.proximos.sort()[0] ?? null,
        previstos: b.proximos.length,
        menorIntervalo: intervalos.length ? Math.min(...intervalos) : null,
      };
    })
    .sort((a, b) => b.disparos + b.previstos - (a.disparos + a.previstos));
}

/** Disparos por semana (segunda a domingo), contando só o que já saiu. */
export function disparosPorSemana(
  disparos: Disparo[],
  semanas: Array<{ inicio: string; fim: string }>,
) {
  return semanas.map(
    (s) =>
      disparos.filter((d) => JA_SAIU.has(d.situacao) && d.dia >= s.inicio && d.dia <= s.fim).length,
  );
}

export type Dica = { nivel: "alerta" | "atencao" | "info"; titulo: string; texto: string };

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString("pt-BR")}%`;
const n = (x: number) => x.toLocaleString("pt-BR");
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Dicas para não cansar a base, a partir do que saiu e do que vai sair. */
export function dicasDeDisparo(entrada: {
  hoje: string;
  envios: EnvioLeve[];
  limiteDiario: number | null;
  disparos: Disparo[];
}): Dica[] {
  const { hoje, envios, limiteDiario, disparos } = entrada;
  const dicas: Dica[] = [];
  const f7 = frequenciaPorContato(envios, hoje, 7);
  const f30 = frequenciaPorContato(envios, hoje, 30);
  const acima = f7.faixas.tres + f7.faixas.quatroMais;
  if (acima > 0)
    dicas.push({
      nivel: acima / Math.max(f7.contatos, 1) > 0.1 ? "alerta" : "atencao",
      titulo: "Contatos recebendo disparos demais",
      texto: `${n(acima)} contatos receberam 3 ou mais disparos nos últimos 7 dias. O recomendado é até ${LIMITES.porSemanaPorContato} por semana; use "Tirar da lista" com as segmentações dos disparos recentes.`,
    });
  if (f30.semAbrir > 0)
    dicas.push({
      nivel: "atencao",
      titulo: "Gente que não abre nada",
      texto: `${n(f30.semAbrir)} contatos receberam 3+ disparos em 30 dias sem abrir nenhum. Continuar mandando derruba a reputação do domínio: faça um reengajamento ou deixe-os de fora por um tempo.`,
    });
  const t30 = taxas(envios.filter((e) => e.dia >= somarDias(hoje, -29)));
  if (t30.enviados >= 200) {
    const desc = t30.descadastros / t30.enviados;
    if (desc >= LIMITES.descadastroAtencao)
      dicas.push({
        nivel: desc >= LIMITES.descadastroAlerta ? "alerta" : "atencao",
        titulo: "Descadastros altos",
        texto: `${pct(desc)} de descadastro nos últimos 30 dias (referência: até 0,3%). Revise frequência e se o público combina com a mensagem.`,
      });
    const falha = t30.falhas / (t30.enviados + t30.falhas);
    if (falha >= LIMITES.falhaAlerta)
      dicas.push({
        nivel: "alerta",
        titulo: "Muitas falhas de entrega",
        texto: `${pct(falha)} dos envios falharam. Limpe e-mails inválidos antes do próximo disparo.`,
      });
  }
  const sem = metricasPorSemana(envios, hoje, 6).filter((s) => s.enviados >= 100);
  if (sem.length >= 3) {
    const ultimas = sem.slice(-2);
    const antes = sem.slice(0, -2);
    const taxa = (l: typeof sem) =>
      l.reduce((a, s) => a + s.aberturas, 0) /
      Math.max(
        l.reduce((a, s) => a + s.enviados, 0),
        1,
      );
    const agora = taxa(ultimas);
    const base = taxa(antes);
    if (base > 0 && agora < base * (1 - LIMITES.quedaDeAbertura))
      dicas.push({
        nivel: "atencao",
        titulo: "Abertura caindo",
        texto: `Abertura das últimas 2 semanas em ${pct(agora)}, contra ${pct(base)} antes. Costuma ser cansaço: espace os envios e varie o assunto.`,
      });
  }
  const futuros = disparos.filter((d) => d.dia >= hoje && d.situacao !== "enviada");
  const porDia = new Map<string, Disparo[]>();
  for (const d of futuros) porDia.set(d.dia, [...(porDia.get(d.dia) ?? []), d]);
  for (const [dia, lista] of [...porDia].sort()) {
    if (lista.length >= LIMITES.campanhasNoDia)
      dicas.push({
        nivel: "atencao",
        titulo: `${lista.length} disparos em ${dm(dia)}`,
        texto: `${lista.map((d) => d.nome).join(", ")}. Se os públicos se cruzam, o mesmo contato recebe tudo no mesmo dia; espalhe pela semana.`,
      });
    const soma = lista.reduce((a, d) => a + (d.publico ?? 0), 0);
    if (limiteDiario && soma > limiteDiario)
      dicas.push({
        nivel: "atencao",
        titulo: `Acima do limite diário em ${dm(dia)}`,
        texto: `Cerca de ${n(soma)} e-mails previstos para um limite de ${n(limiteDiario)}/dia: o resto sai nos dias seguintes.`,
      });
  }
  for (const b of resumoDasBases(disparos, hoje)) {
    if (b.disparos >= 4)
      dicas.push({
        nivel: "atencao",
        titulo: `Base muito usada: ${b.nome}`,
        texto: `${b.disparos} disparos para essa base nos últimos 30 dias${b.previstos ? ` e mais ${b.previstos} previsto(s)` : ""}. Dê uma pausa ou divida a base.`,
      });
    else if (b.menorIntervalo !== null && b.menorIntervalo < 3 && b.previstos)
      dicas.push({
        nivel: "atencao",
        titulo: `Disparos colados na mesma base: ${b.nome}`,
        texto: `Só ${b.menorIntervalo} dia(s) entre dois disparos para essa base. O ideal é ao menos 3 a 4 dias entre eles (reengajamento de quem não abriu é a exceção).`,
      });
  }
  for (const d of futuros) {
    if (d.publico && d.recentes !== null && d.recentes / d.publico >= LIMITES.recenteAtencao)
      dicas.push({
        nivel: "atencao",
        titulo: `Público já impactado: ${d.nome}`,
        texto: `${pct(d.recentes / d.publico)} do público (${n(d.recentes)} de ${n(d.publico)}) recebeu e-mail nos últimos ${LIMITES.diasRecentes} dias.`,
      });
    const dow = new Date(`${d.dia}T12:00:00Z`).getUTCDay();
    if (dow === 0 || dow === 6)
      dicas.push({
        nivel: "info",
        titulo: `Disparo no fim de semana: ${d.nome}`,
        texto: `Agendado para ${dm(d.dia)}. Em B2B, terça a quinta de manhã costuma ter a melhor abertura.`,
      });
  }
  const ordem = { alerta: 0, atencao: 1, info: 2 };
  return dicas.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}

/** Semanas (domingo a sábado) que cobrem o mês `AAAA-MM`. */
export function semanasDoMes(mes: string) {
  const primeiro = `${mes}-01`;
  let dia = somarDias(primeiro, -new Date(`${primeiro}T12:00:00Z`).getUTCDay());
  const semanas: string[][] = [];
  do {
    const s: string[] = [];
    for (let i = 0; i < 7; i++) {
      s.push(dia);
      dia = somarDias(dia, 1);
    }
    semanas.push(s);
  } while (dia.slice(0, 7) === mes);
  return semanas;
}
