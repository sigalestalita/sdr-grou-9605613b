import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SEM_TOPO, renderEmail } from "./render";
import { RESPONDER_PARA_PADRAO } from "./responder-para";
import {
  BASE_ASSINATURA,
  MARCADOR_ASSINATURA,
  corpoJaTemAssinatura,
  cssModoEscuro,
  escolherAssinatura,
  emailEfetivoDaAssinatura,
  encaixeDaAssinatura,
  htmlDaAssinatura,
  pacoteDaAssinatura,
  pacoteParaEnvio,
  assinaturaDoRemetente,
  tabelaDeAssinaturaAusente,
  type LinhaAssinatura,
} from "./assinatura";

const FIXO = "marcela.vaz@grougp.com.br";
const DONO = "maicon.pellizzaro@grougp.com.br";
const PESSOA = "lisiane@grougp.com.br";
const MARKETING = RESPONDER_PARA_PADRAO;

function linha(email: string, extra: Partial<LinhaAssinatura> = {}): LinhaAssinatura {
  return {
    email,
    nome_exibicao: extra.nome_exibicao ?? email.split("@")[0],
    cargo: extra.cargo ?? "Comercial",
    telefone: extra.telefone ?? null,
    foto_url: extra.foto_url === undefined ? `${BASE_ASSINATURA}/fotos/x.png` : extra.foto_url,
    ativo: extra.ativo ?? true,
  };
}

const CATALOGO: LinhaAssinatura[] = [
  linha(FIXO, { nome_exibicao: "Marcela Vaz", cargo: "CS", telefone: "+55 51 99525-3272" }),
  linha(DONO, {
    nome_exibicao: "Maicon Pellizzaro",
    cargo: "Executivo de Negócios I",
    telefone: "+55 51 99191-5875",
    foto_url: `${BASE_ASSINATURA}/fotos/maicon-pellizzaro.png`,
  }),
  linha(PESSOA, {
    nome_exibicao: "Lisiane Baudini",
    foto_url: `${BASE_ASSINATURA}/fotos/lisiane-baudini.png`,
  }),
  linha("talita.sigales@grougp.com.br", {
    nome_exibicao: "Talita Sigales",
    cargo: "Head of Growth & Marketing",
    foto_url: `${BASE_ASSINATURA}/fotos/talita-sigales.png`,
  }),
  linha("fernanda@grougp.com.br", {
    nome_exibicao: "Fernanda Fuhrmeister",
    cargo: "CEO",
    foto_url: null,
  }),
  linha(MARKETING, { nome_exibicao: "Marketing Grou", cargo: "Marketing", foto_url: null }),
];

describe("remetente efetivo da assinatura", () => {
  it("no modo fixo usa o endereço da campanha e ignora dono e pessoa", () => {
    expect(
      emailEfetivoDaAssinatura({
        modo: "fixo",
        fixo: FIXO,
        emailDoDono: DONO,
        emailDaPessoa: PESSOA,
      }),
    ).toBe(FIXO);
    expect(emailEfetivoDaAssinatura({ fixo: `  ${FIXO.toUpperCase()}  ` })).toBe(FIXO);
  });

  it("sem endereço fixo cai em marketing@", () => {
    expect(emailEfetivoDaAssinatura({ modo: "fixo", fixo: null })).toBe(MARKETING);
    expect(emailEfetivoDaAssinatura({ modo: "fixo", fixo: "  " })).toBe(MARKETING);
    expect(emailEfetivoDaAssinatura({ modo: "executivo", fixo: null, emailDoDono: null })).toBe(
      MARKETING,
    );
    expect(emailEfetivoDaAssinatura({ modo: "pessoa", fixo: "", emailDaPessoa: null })).toBe(
      MARKETING,
    );
  });

  it("no modo executivo usa o e-mail do dono da empresa", () => {
    expect(
      emailEfetivoDaAssinatura({
        modo: "executivo",
        fixo: FIXO,
        emailDoDono: `  ${DONO.toUpperCase()}  `,
        emailDaPessoa: PESSOA,
      }),
    ).toBe(DONO);
  });

  it("no modo executivo, sem dono, usa o endereço fixo", () => {
    for (const emailDoDono of [null, undefined, "", "   ", "Maicon"]) {
      expect(emailEfetivoDaAssinatura({ modo: "executivo", fixo: FIXO, emailDoDono })).toBe(FIXO);
    }
  });

  it("no modo pessoa usa o e-mail escolhido", () => {
    expect(
      emailEfetivoDaAssinatura({
        modo: "pessoa",
        fixo: FIXO,
        emailDoDono: DONO,
        emailDaPessoa: ` ${PESSOA} `,
      }),
    ).toBe(PESSOA);
  });

  it("no modo pessoa, sem e-mail, usa o endereço fixo", () => {
    expect(emailEfetivoDaAssinatura({ modo: "pessoa", fixo: FIXO, emailDaPessoa: null })).toBe(
      FIXO,
    );
    expect(emailEfetivoDaAssinatura({ modo: "pessoa", fixo: FIXO, emailDaPessoa: "Lisiane" })).toBe(
      FIXO,
    );
  });
});

describe("escolha e reserva da assinatura", () => {
  it("casa pelo e-mail em minúsculas", () => {
    expect(escolherAssinatura(DONO.toUpperCase(), CATALOGO)?.nome_exibicao).toBe(
      "Maicon Pellizzaro",
    );
  });

  it("sem cadastro ou inativa cai em marketing@", () => {
    expect(escolherAssinatura("ninguem@grougp.com.br", CATALOGO)?.email).toBe(MARKETING);
    const inativo = CATALOGO.map((l) => (l.email === DONO ? { ...l, ativo: false } : l));
    expect(escolherAssinatura(DONO, inativo)?.email).toBe(MARKETING);
  });

  it("marketing@ inativa ou ausente não inventa assinatura", () => {
    const semPadrao = CATALOGO.filter((l) => l.email !== MARKETING);
    expect(escolherAssinatura("ninguem@grougp.com.br", semPadrao)).toBeNull();
    const padraoOff = CATALOGO.map((l) => (l.email === MARKETING ? { ...l, ativo: false } : l));
    expect(escolherAssinatura(MARKETING, padraoOff)).toBeNull();
    expect(escolherAssinatura("ninguem@grougp.com.br", padraoOff)).toBeNull();
  });

  it("tabela ausente (null) não gera pacote; tabela vazia também não", () => {
    expect(pacoteParaEnvio({ modo: "fixo", fixo: FIXO, linhas: null })).toBeNull();
    expect(
      pacoteParaEnvio({ modo: "executivo", fixo: FIXO, emailDoDono: DONO, linhas: [] }),
    ).toBeNull();
  });

  it("campanha marcada sem assinatura não leva assinatura nenhuma", () => {
    expect(
      pacoteParaEnvio({
        modo: "executivo",
        fixo: FIXO,
        emailDoDono: DONO,
        linhas: CATALOGO,
        semAssinatura: true,
      }),
    ).toBeNull();
    expect(
      pacoteParaEnvio({ modo: "fixo", fixo: FIXO, linhas: CATALOGO, semAssinatura: false }),
    ).not.toBeNull();
  });

  it("o pacote do envio segue o modo", () => {
    expect(
      pacoteParaEnvio({ modo: "executivo", fixo: FIXO, emailDoDono: DONO, linhas: CATALOGO })?.html,
    ).toContain("Maicon Pellizzaro");
    expect(
      pacoteParaEnvio({ modo: "pessoa", fixo: FIXO, emailDaPessoa: PESSOA, linhas: CATALOGO })
        ?.html,
    ).toContain("Lisiane Baudini");
    expect(
      pacoteParaEnvio({ modo: "fixo", fixo: FIXO, emailDoDono: DONO, linhas: CATALOGO })?.html,
    ).toContain("Marcela Vaz");
  });
});

describe("HTML da assinatura", () => {
  const talita = CATALOGO.find((l) => l.email.startsWith("talita"))!;

  it("monta o bloco do portal com foto, mailto, logo, faixa e modo escuro no CSS", () => {
    const pacote = pacoteDaAssinatura(talita);
    expect(pacote.html.startsWith(MARCADOR_ASSINATURA)).toBe(true);
    expect(pacote.html).toContain('role="presentation"');
    expect(pacote.html).toContain('width="76"');
    expect(pacote.html).toContain("talita-sigales.png");
    expect(pacote.html).toContain("mailto:talita.sigales@grougp.com.br");
    expect(pacote.html).toContain("Head of Growth &amp; Marketing");
    expect(pacote.html).toContain("logo-contorno.png");
    expect(pacote.html).toContain("faixa-lema.png");
    expect(pacote.html).toContain("https://grougp.com");
    expect(pacote.html).not.toContain("<style");
    expect(pacote.html).not.toContain("yagosiman.com");
    expect(pacote.css).toContain("prefers-color-scheme: dark");
    expect(pacote.css).toContain("[data-ogsc]");
    expect(pacote.css).toContain(`${BASE_ASSINATURA}/logo-branco.png`);
    expect(pacote.css).toContain(`${BASE_ASSINATURA}/faixa-lema-escuro.png`);
    expect(pacote.css).not.toContain("yagosiman.com");
    expect(pacote.texto).toContain("Talita Sigales");
    expect(pacote.texto).toContain("https://grougp.com");
  });

  it("sem foto não abre a coluna da foto; com telefone, o tel: entra", () => {
    const fernanda = pacoteDaAssinatura(CATALOGO.find((l) => l.email.startsWith("fernanda"))!);
    expect(fernanda.html).not.toContain('width="76"');
    expect(fernanda.html).toContain("Fernanda Fuhrmeister");
    expect(fernanda.html).toContain("logo-contorno.png");
    const maicon = pacoteDaAssinatura(CATALOGO.find((l) => l.email === DONO)!);
    expect(maicon.html).toContain('href="tel:+55 51 99191-5875"');
    expect(
      htmlDaAssinatura({ nome: "Marketing Grou", cargo: "Marketing", email: MARKETING }).includes(
        'width="76"',
      ),
    ).toBe(false);
    expect(
      htmlDaAssinatura({
        nome: "X",
        cargo: "Y",
        email: "a@b.com",
        fotoUrl: "http://inseguro.example/a.png",
      }),
    ).not.toContain('width="76"');
  });

  it("o render cola uma vez, antes do descadastro, com o CSS no head e sem rastrear o link da assinatura", () => {
    const pacote = pacoteDaAssinatura(talita);
    const r = renderEmail({
      assunto: "Oi",
      corpo: "Veja https://exemplo.com/oferta",
      formato: "texto",
      contato: { email: "a@b.com", nome: "Ana" },
      urlClique: (u) => `https://c/clique?u=${encodeURIComponent(u)}`,
      urlDescadastro: "https://c/descadastro?t=1",
      assinatura: pacote,
    });
    expect(r.html.split(MARCADOR_ASSINATURA).length - 1).toBe(1);
    expect(r.html.indexOf("prefers-color-scheme")).toBeLessThan(r.html.indexOf("</head>"));
    expect(r.html.indexOf(MARCADOR_ASSINATURA)).toBeGreaterThan(r.html.indexOf("<body"));
    expect(r.html.indexOf(MARCADOR_ASSINATURA)).toBeLessThan(r.html.indexOf("Descadastre-se"));
    expect(r.html).toContain("https://c/clique?u=");
    expect(r.html).toContain('href="https://grougp.com"');
    expect(r.html).toContain('href="mailto:talita.sigales@grougp.com.br"');
    expect(r.html).not.toContain("clique?u=https%3A%2F%2Fgrougp.com");
    expect(r.html).not.toContain("yagosiman.com");
    expect(r.texto).toContain("Talita Sigales");
    expect(r.texto).toContain("https://c/descadastro?t=1");
    expect(r.texto.indexOf("Talita Sigales")).toBeLessThan(r.texto.indexOf("descadastro"));
  });

  it("não cola de novo se o corpo já tem a assinatura, e o e-mail pessoal também leva", () => {
    const pacote = pacoteDaAssinatura(talita);
    const repetido = renderEmail({
      assunto: "Oi",
      corpo: `<p>Olá</p>${pacote.html}`,
      formato: "html",
      contato: { email: "a@b.com" },
      urlDescadastro: "https://c/sair",
      assinatura: pacote,
    });
    expect(repetido.html.split(MARCADOR_ASSINATURA).length - 1).toBe(1);
    expect(corpoJaTemAssinatura(pacote.html)).toBe(true);
    expect(encaixeDaAssinatura(pacote.html, pacote).html).toBe("");

    const pessoal = renderEmail({
      assunto: "Oi",
      corpo: "Um oi.",
      formato: "texto",
      contato: { email: "a@b.com" },
      urlDescadastro: "https://c/sair",
      imagemTopo: SEM_TOPO,
      assinatura: pacote,
    });
    expect(pessoal.html).toContain(MARCADOR_ASSINATURA);
    expect(pessoal.html).toContain("Descadastre-se");
    expect(pessoal.html.indexOf(MARCADOR_ASSINATURA)).toBeLessThan(
      pessoal.html.indexOf("Descadastre-se"),
    );
  });

  it("sem assinatura o e-mail continua só com o descadastro", () => {
    const r = renderEmail({
      assunto: "Oi",
      corpo: "Texto",
      formato: "texto",
      contato: { email: "a@b.com" },
      urlDescadastro: "https://c/sair",
    });
    expect(r.html).not.toContain(MARCADOR_ASSINATURA);
    expect(r.html).not.toContain("grou-moldura");
    expect(r.html).toContain("Descadastre-se");
    expect(cssModoEscuro("https://compass.grougp.com/assinaturas")).toContain("logo-branco.png");
  });
});

describe("migração e imagens", () => {
  const sql = readFileSync("drizzle/migrations/0052_email_assinaturas.sql", "utf8");
  const emails = [
    "carolina@grougp.com.br",
    "douglas.ordovas@grougp.com.br",
    "fabiana@grougp.com.br",
    "fernanda@grougp.com.br",
    "isac.rodrigues@grougp.com.br",
    "lauren.garcia@grougp.com.br",
    "leticia.borges@grougp.com.br",
    "lisiane@grougp.com.br",
    "luciana.masiero@grougp.com.br",
    "maicon.pellizzaro@grougp.com.br",
    "marcela.vaz@grougp.com.br",
    "mariana.borges@grougp.com.br",
    "mariana@grougp.com.br",
    "natalia.ramuno@grougp.com.br",
    "tais.oliari@grougp.com.br",
    "talita.sigales@grougp.com.br",
    "yago.siman@grougp.com.br",
    "marketing@grougp.com.br",
  ];

  it("semeia as 18 pessoas, sem hotlink, e o rollback apaga a tabela", () => {
    expect(emails).toHaveLength(18);
    for (const email of emails) expect(sql).toContain(`'${email}'`);
    expect(sql).not.toContain("yagosiman.com");
    expect(sql).toContain("https://compass.grougp.com/assinaturas/fotos/talita-sigales.png");
    expect(sql).toContain("Executivo de Negócios I");
    const fernanda = sql.split("\n").find((l) => l.includes("fernanda@grougp.com.br"));
    expect(fernanda).toBeTruthy();
    expect(fernanda).not.toContain(".png");
    const marketing = sql.split("\n").find((l) => l.includes("'marketing@grougp.com.br'"));
    expect(marketing).not.toContain(".png");
    const rollback = readFileSync("drizzle/rollbacks/0052_email_assinaturas.sql", "utf8");
    expect(rollback).toContain("DROP TABLE IF EXISTS public.email_assinaturas");
  });

  it("as fotos citadas na semente existem em public/assinaturas", () => {
    expect(existsSync("public/assinaturas/logo-contorno.png")).toBe(true);
    expect(existsSync("public/assinaturas/logo-branco.png")).toBe(true);
    expect(existsSync("public/assinaturas/faixa-lema.png")).toBe(true);
    expect(existsSync("public/assinaturas/faixa-lema-escuro.png")).toBe(true);
    const fotos = [...sql.matchAll(/assinaturas\/fotos\/([a-z0-9-]+\.png)/g)].map((m) => m[1]);
    expect(new Set(fotos).size).toBe(16);
    for (const foto of fotos) expect(existsSync(`public/assinaturas/fotos/${foto}`)).toBe(true);
    expect(existsSync("public/assinaturas/fotos/fernanda-fuhrmeister.png")).toBe(false);
  });

  it("reconhece tabela ausente e não esconde outro erro", () => {
    expect(
      tabelaDeAssinaturaAusente({
        code: "42P01",
        message: 'relation "email_assinaturas" does not exist',
      }),
    ).toBe(true);
    expect(
      tabelaDeAssinaturaAusente({
        code: "PGRST205",
        message: "Could not find the table 'public.email_assinaturas' in the schema cache",
      }),
    ).toBe(true);
    expect(tabelaDeAssinaturaAusente("relation email_assinaturas does not exist")).toBe(true);
    expect(
      tabelaDeAssinaturaAusente({
        code: "42501",
        message: "permission denied for table email_assinaturas",
      }),
    ).toBe(false);
  });
});

describe("assinatura do remetente", () => {
  const linhas = [
    {
      email: "marketing@grougp.com.br",
      nome_exibicao: "Marketing Grou",
      cargo: "Marketing",
      telefone: null,
      foto_url: null,
      ativo: true,
    },
    {
      email: "mariana@grougp.com.br",
      nome_exibicao: "Mariana Uebel",
      cargo: "CEO",
      telefone: null,
      foto_url: null,
      ativo: true,
    },
    {
      email: "inativa@grougp.com.br",
      nome_exibicao: "Inativa",
      cargo: "X",
      telefone: null,
      foto_url: null,
      ativo: false,
    },
  ];
  it("remetente com assinatura assina, mesmo com respostas para marketing@", () => {
    const p = pacoteParaEnvio({
      modo: "fixo",
      fixo: null,
      remetente: "Mariana@grougp.com.br",
      linhas,
    });
    expect(p?.html).toContain("Mariana Uebel");
  });
  it("remetente marketing@, sem assinatura ou inativo: vale quem responde", () => {
    expect(assinaturaDoRemetente("marketing@grougp.com.br", linhas)).toBeNull();
    expect(assinaturaDoRemetente("ninguem@grougp.com.br", linhas)).toBeNull();
    expect(assinaturaDoRemetente("inativa@grougp.com.br", linhas)).toBeNull();
    const p = pacoteParaEnvio({
      modo: "fixo",
      fixo: null,
      remetente: "ninguem@grougp.com.br",
      linhas,
    });
    expect(p?.html).toContain("Marketing Grou");
  });
});
