/*
 * Captura a apresentação comercial (apresentacao.grougp.com) para o acervo de
 * slides do Compass: uma imagem por slide, com o programa de cada um, e a
 * posição de cada preço (que sai em branco na imagem e vira campo editável na
 * proposta).
 *
 * Uso:
 *   node scripts/apresentacao/capturar.cjs <pasta-de-saida>              (só captura)
 *   COMPASS_ACERVO_TOKEN=... node scripts/apresentacao/capturar.cjs <pasta> --enviar
 *
 * Precisa do Playwright com Chromium. O token de envio é o do gancho
 * /api/public/hooks/acervo-site (o banco guarda só o hash, em
 * app_settings.acervo_site_token).
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const SITE = process.env.APRESENTACAO_URL || "https://apresentacao.grougp.com/";
const COMPASS = process.env.COMPASS_URL || "https://compass.grougp.com";

async function capturar(saida) {
  fs.mkdirSync(saida, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 2,
  });
  await page.goto(SITE.replace(/#.*$/, "") + "#/imprimir", {
    waitUntil: "networkidle",
    timeout: 120000,
  });
  await page.waitForSelector("[data-gpp-folha]", { timeout: 60000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  // Preços à mostra (o padrão do site é "Sob consulta"), para medir onde ficam.
  await page.evaluate(() => document.documentElement.setAttribute("data-grou-valores", "on"));
  // A visão de impressão abre o seletor "O que vai no PDF?" por cima; fora com ele
  // e com o que fica fixo na tela (barra, botões), para não sair no slide.
  await page.addStyleTag({
    content:
      "[data-gv]::after{content:none!important}.gpp-tela,.gpp-botao,.gv-botao,.gv-chave{display:none!important}" +
      "html,body{overflow:visible!important}",
  });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("body *")) {
      const p = getComputedStyle(el).position;
      if ((p === "fixed" || p === "sticky") && !el.closest("[data-gpp-folha]"))
        el.style.setProperty("display", "none", "important");
    }
  });
  // Carrega as imagens preguiçosas rolando a página inteira.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 800) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);

  const slides = await page.evaluate(() => {
    const PRECO = /R\$\s?\d/;
    const MERCADO = /R\$\s?[\d.,]+\s?(bi\b|bilh|mi\b|milh|tri\b|trilh)/i;
    // .v19-calc é a calculadora do GrouTalent: valor calculado, não preço.
    const FORA = ".v19-calc, script, style, input, select, textarea, button";
    const txt = (el) => ((el && el.textContent) || "").replace(/\s+/g, " ").trim();
    const folhas = [...document.querySelectorAll("[data-gpp-folha]")];
    return folhas.map((f, i) => {
      const bloco = f.parentElement;
      const programa = txt(bloco.querySelector(":scope > h3"));
      const titulo = txt(f.querySelector("h1, h2")).slice(0, 300) || null;
      const r = f.getBoundingClientRect();
      // Cada preço: o elemento que tem "R$ <número>" no próprio texto.
      const alvos = new Set();
      const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (!n.nodeValue || !PRECO.test(n.nodeValue)) continue;
        const el = n.parentElement;
        if (!el || el.closest(FORA)) continue;
        if (MERCADO.test(txt(el))) continue;
        alvos.add(el);
      }
      const campos = [];
      let k = 0;
      for (const el of alvos) {
        const q = el.getBoundingClientRect();
        if (q.width < 2 || q.height < 2) continue;
        const cs = getComputedStyle(el);
        const canvas = el.closest("[data-canvas]");
        const escala = canvas
          ? canvas.getBoundingClientRect().width / (canvas.offsetWidth || 1)
          : 1;
        const fill = cs.webkitTextFillColor;
        const cor = fill && !/rgba\(0, 0, 0, 0\)|transparent/.test(fill) ? fill : cs.color;
        el.setAttribute("data-campo-acervo", String(k++));
        const alinhar =
          cs.textAlign === "center" ? "center" : /right|end/.test(cs.textAlign) ? "right" : "left";
        campos.push({
          x: +(((q.left - r.left) / r.width) * 100).toFixed(3),
          y: +(((q.top - r.top) / r.height) * 100).toFixed(3),
          w: +((q.width / r.width) * 100).toFixed(3),
          h: +((q.height / r.height) * 100).toFixed(3),
          texto: txt(el),
          fonte: +(((parseFloat(cs.fontSize) * escala) / r.width) * 100).toFixed(3),
          peso: Number(cs.fontWeight) || 400,
          cor,
          alinhar,
          familia: (cs.fontFamily || "").split(",")[0].replace(/["']/g, "").trim() || null,
        });
      }
      f.setAttribute("data-folha-acervo", String(i));
      return { ordem: i + 1, programaNome: programa, titulo, campos };
    });
  });

  // Os preços saem em branco na imagem (o fundo fica): o valor vem da proposta.
  await page.addStyleTag({
    content:
      "[data-campo-acervo],[data-campo-acervo] *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}",
  });
  await page.waitForTimeout(300);
  const els = await page.$$("[data-folha-acervo]");
  for (let i = 0; i < els.length; i++) {
    await els[i].scrollIntoViewIfNeeded();
    await els[i].screenshot({
      path: path.join(saida, `${String(i + 1).padStart(3, "0")}.jpg`),
      type: "jpeg",
      quality: 85,
    });
  }
  await browser.close();
  fs.writeFileSync(path.join(saida, "slides.json"), JSON.stringify(slides, null, 1));
  return slides;
}

async function enviar(saida, slides) {
  const token = process.env.COMPASS_ACERVO_TOKEN;
  if (!token) throw new Error("Defina COMPASS_ACERVO_TOKEN");
  const url = `${COMPASS}/api/public/hooks/acervo-site`;
  const importacao = `site-${Date.now()}`;
  const post = async (corpo) => {
    for (let t = 1; t <= 4; t++) {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(corpo),
      });
      if (r.ok) return r.json();
      const msg = await r.text();
      if (r.status < 500 || t === 4) throw new Error(`${r.status} ${msg.slice(0, 300)}`);
      await new Promise((ok) => setTimeout(ok, 1500 * t));
    }
  };
  const urls = [];
  for (const s of slides) {
    const arq = path.join(saida, `${String(s.ordem).padStart(3, "0")}.jpg`);
    const { url: u } = await post({
      acao: "slide",
      importacao,
      ordem: s.ordem,
      arquivo: fs.readFileSync(arq).toString("base64"),
    });
    urls.push(u);
    process.stdout.write(`\r${s.ordem}/${slides.length}`);
  }
  process.stdout.write("\n");
  return post({
    acao: "concluir",
    importacao,
    slides: slides.map((s, i) => ({
      ordem: s.ordem,
      programaNome: s.programaNome,
      titulo: s.titulo,
      imagemUrl: urls[i],
      campos: s.campos,
    })),
  });
}

(async () => {
  const saida = process.argv[2];
  if (!saida) throw new Error("Informe a pasta de saída");
  const slides = await capturar(saida);
  const comPreco = slides.filter((s) => s.campos.length);
  const nCampos = comPreco.reduce((a, s) => a + s.campos.length, 0);
  console.log(`${slides.length} slides; ${comPreco.length} com preço (${nCampos} campos)`);
  if (process.argv.includes("--enviar")) console.log(JSON.stringify(await enviar(saida, slides)));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
