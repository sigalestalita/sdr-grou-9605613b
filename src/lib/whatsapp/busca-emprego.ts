/*
 * Quem escreve procurando vaga.
 *
 * Chega pelo mesmo anúncio e pelo mesmo número: "vocês estão contratando?".
 * Não é lead, e tratar como lead gasta o tempo da SDR e o da pessoa — que só
 * quer saber para onde mandar o currículo.
 *
 * A detecção é de código, não do modelo: a resposta aqui é sempre a mesma e o
 * card vai para desqualificado. Decisão automática com consequência no funil
 * precisa ser previsível.
 */

/** Para onde mandar currículo. */
export const EMAIL_DE_RH = "rh@grougp.com.br";

function normalizar(texto: string | null | undefined): string {
  return (texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const PISTAS = [
  /\b(voces|vcs)\s+(estao|tao|est[aã]o)\s+contratando\b/,
  /\bestao\s+contratando\b/,
  /\bta[o]?\s+contratando\b/,
  /\bh[aá]\s+vagas?\b/,
  /\btem\s+vagas?\b/,
  /\bvaga\s+(de|para|aberta)\b/,
  /\bcurriculo\b/,
  /\bcurr[ií]culos?\b/,
  /\bcv\b/,
  /\b(tem|tem algum|ha|ha algum|existe|existe algum|abriu|abriram)\s+processos?\s+seletivos?\b/,
  /\bprocessos?\s+seletivos?\s+(aberto|abertos|em aberto)\b/,
  /\b(quero|gostaria de|estou|to)\s+(procurando|buscando)\s+(emprego|trabalho|vaga|recoloca)/,
  /\btrabalhar\s+(com|na|ai)\s+voc/,
  /\bme\s+candidatar\b/,
  /\benviar\s+(meu\s+)?curr/,
  /\boportunidade\s+de\s+(emprego|trabalho)\b/,
];

/*
 * Palavras que aparecem em conversa comercial e não podem virar falso
 * positivo: quem diz "quero contratar o PDA" está comprando, não pedindo vaga.
 */
const COMERCIAL = [
  /\bcontratar\s+(o\s+|a\s+|um\s+|uma\s+)?(pda|assessment|licenca|plano|servico|solucao|treinamento|capacita)/,
  /\bcontratar\s+voces\b/,
  /\bquero\s+contratar\b/,
  /*
   * Quem trabalha COM recrutamento é o cliente da Grou, não candidato.
   * "Sou Head de Recrutamento e Seleção", "faço recrutamento para várias
   * empresas", "sou sócia de uma empresa de recrutamento" — todos esses foram
   * desqualificados como "procurando vaga" antes desta regra (03/12/2026).
   */
  /\b(sou|somos|trabalho|atuo|atuamos|faco|fazemos)\b.{0,60}\b(recrutamento|selecao|r&s|rh|recursos humanos|consultoria|psicolog)/,
  /\b(head|gerente|coordenador|coordenadora|diretor|diretora|analista|socio|socia|co-?founder|fundador|fundadora|ceo|dona|dono)\b.{0,40}\b(recrutamento|selecao|rh|recursos humanos|gente|pessoas)/,
  /\b(empresa|consultoria|agencia)\s+de\s+(recrutamento|selecao|rh|recursos humanos)/,
  /\b(meus|nossos|para|pros|aos)\s+clientes\b/,
  /\b(area|parte)\s+de\s+recrutamento\b/,
  /\b(para|pra)\s+(desenvolvimento|recrutamento|selecao)\b/,
  /*
   * Resposta automática do WhatsApp de outra empresa ("Se você é candidato,
   * envie seu currículo..."): é a empresa que a gente abordou, não um
   * candidato.
   */
  /\bse\s+voce\s+(e|for)\s+candidat/,
  /\bcanal\s+exclusivo\b/,
  /\bagradecemos\s+(o\s+seu\s+|o\s+|seu\s+)?contato\b/,
];

export function procuraEmprego(texto: string | null | undefined): boolean {
  const t = normalizar(texto);
  if (!t.trim()) return false;
  if (COMERCIAL.some((re) => re.test(t))) return false;
  return PISTAS.some((re) => re.test(t));
}

/** A resposta, sempre a mesma: educada, útil e sem prometer retorno. */
export function respostaParaCandidato(primeiroNome: string | null | undefined): string {
  const nome = (primeiroNome ?? "").trim().split(" ")[0];
  const abertura = nome ? `Oi ${nome}!` : "Oi!";
  return [
    `${abertura} Obrigada pelo contato.`,
    "",
    "Por aqui a gente cuida das soluções de gestão de pessoas para empresas e consultorias, então as vagas não passam por este canal.",
    "",
    `Para se candidatar, é só enviar seu currículo para ${EMAIL_DE_RH} — é lá que o time de RH acompanha.`,
    "",
    "Boa sorte!",
  ].join("\n");
}
