import type { SupabaseClient } from "@supabase/supabase-js";
import type { CtxNucleo } from "@/lib/nucleo";
import { enviarEmailInterno } from "@/lib/email-interno.server";
import {
  CORTESIA_EMAIL,
  FATURAMENTO_EMAIL,
  montarEmailDaVenda,
} from "@/lib/faturamento/email-venda";

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

/**
 * Depois do ganho gravado: manda ao faturamento o e-mail da venda (cópia e
 * "responder para" = quem fechou) e anota no negócio se foi ou se falhou.
 * Lê com a sessão de quem fechou. Quem chama põe em try/catch.
 */
export async function avisarFaturamentoDaVenda(context: CtxNucleo, dealId: string) {
  const db = context.supabase as unknown as SupabaseClient;
  const para = (process.env["FATURAMENTO_EMAIL"] ?? "").trim() || FATURAMENTO_EMAIL;
  let enviado = false;
  let copia: string | null = null;
  let cortesia = false;

  try {
    const { data: negocio } = await db
      .from("deals")
      .select(
        "id, nome, status, company_id, contact_id, executivo_user_id, amount, valor_impostos, cortesia, cnpj_faturamento, produtos_texto, oc_situacao, ordem_compra_numero, oc_anexo_url, emissao_prevista_em, prazo_pagamento, forma_pagamento, parcelas, contato_faturamento_id, emails_faturamento, observacao_adm, closed_at",
      )
      .eq("id", dealId)
      .maybeSingle();
    const d = negocio as Linha | null;
    // Sem acesso ou o ganho não gravou: não há venda para avisar.
    if (!d || d["status"] !== "won") return;

    const contatoIds = [txt(d["contact_id"]), txt(d["contato_faturamento_id"])].filter(
      (i): i is string => !!i,
    );
    const pessoaIds = [...new Set([txt(d["executivo_user_id"]), context.userId])].filter(
      (i): i is string => !!i,
    );
    const companyId = txt(d["company_id"]);
    const [itens, empresa, contatos, pessoas] = await Promise.all([
      db
        .from("deal_products")
        .select("nome, quantidade, total")
        .eq("deal_id", dealId)
        .order("ordem"),
      companyId
        ? db.from("companies").select("nome, cnpj").eq("id", companyId).maybeSingle()
        : Promise.resolve({ data: null }),
      contatoIds.length
        ? db.from("contacts").select("id, nome, email, telefone, phones").in("id", contatoIds)
        : Promise.resolve({ data: [] }),
      db.from("profiles").select("id, full_name, email").in("id", pessoaIds),
    ]);
    const emp = empresa.data as Linha | null;
    const contato = (id: unknown) =>
      ((contatos.data ?? []) as Linha[]).find((c) => c["id"] === id) ?? null;
    const pessoa = (id: unknown) =>
      ((pessoas.data ?? []) as Linha[]).find((p) => p["id"] === id) ?? null;
    const principal = contato(d["contact_id"]);
    const rh = contato(d["contato_faturamento_id"]);
    const quemFechou = pessoa(context.userId);
    copia = txt(quemFechou?.["email"]);
    const telefones = principal?.["phones"];

    const email = montarEmailDaVenda({
      nome: txt(d["nome"]),
      empresa: txt(emp?.["nome"]),
      contatoNome: txt(principal?.["nome"]),
      contatoEmail: txt(principal?.["email"]),
      contatoTelefone:
        txt(principal?.["telefone"]) ?? (Array.isArray(telefones) ? txt(telefones[0]) : null),
      executivo: txt(pessoa(d["executivo_user_id"])?.["full_name"]),
      cnpj: txt(d["cnpj_faturamento"]) ?? txt(emp?.["cnpj"]),
      itens: ((itens.data ?? []) as Linha[]).map((i) => ({
        nome: txt(i["nome"]),
        quantidade: num(i["quantidade"]),
        total: num(i["total"]),
      })),
      produtosTexto: txt(d["produtos_texto"]),
      valor: num(d["amount"]),
      impostos: num(d["valor_impostos"]),
      ocSituacao: txt(d["oc_situacao"]),
      ocNumero: txt(d["ordem_compra_numero"]),
      ocAnexoUrl: txt(d["oc_anexo_url"]),
      emissaoPrevistaEm: txt(d["emissao_prevista_em"]),
      prazoPagamento: txt(d["prazo_pagamento"]),
      formaPagamento: txt(d["forma_pagamento"]),
      parcelas: num(d["parcelas"]),
      rhNome: txt(rh?.["nome"]),
      rhEmail: txt(rh?.["email"]),
      emailsExtras: Array.isArray(d["emails_faturamento"])
        ? (d["emails_faturamento"] as string[])
        : null,
      observacao: txt(d["observacao_adm"]),
      cortesia: d["cortesia"] === true,
      fechadoPor: txt(quemFechou?.["full_name"]),
      fechadoEm: txt(d["closed_at"]),
    });

    cortesia = d["cortesia"] === true;
    enviado = await enviarEmailInterno({
      // Cortesia: a Talita também recebe, porque é ela quem cria o acesso no Grou Academy.
      para: cortesia ? [para, CORTESIA_EMAIL] : [para],
      assunto: email.assunto,
      titulo: email.titulo,
      corpoHtml: email.corpoHtml,
      link: `/negocio/${dealId}`,
      botao: "Abrir no Compass",
      // Sai em nome de quem registrou a venda.
      de: { nome: txt(quemFechou?.["full_name"]), email: copia },
      ...(copia
        ? {
            // Quem já recebe como destinatário não entra de novo em cópia.
            ...(copia !== para && !(cortesia && copia === CORTESIA_EMAIL) ? { cc: [copia] } : {}),
            replyTo: copia,
          }
        : {}),
    });
  } catch (err) {
    console.error("[email-venda]", err);
    enviado = false;
  }

  await db.from("deal_activities").insert({
    deal_id: dealId,
    tipo: "nota",
    descricao: enviado
      ? `E-mail da venda enviado ao faturamento (${para}${cortesia ? ` e ${CORTESIA_EMAIL}` : ""}${copia ? `, cópia para ${copia}` : ""})`
      : "Falha ao enviar o e-mail da venda ao faturamento",
    author_id: context.userId,
  } as never);
}

/**
 * A venda foi desfeita no Compass: quem recebeu o e-mail da venda (o
 * faturamento, e a Talita se era cortesia) fica sabendo, com o motivo.
 */
export async function avisarFaturamentoVendaDesfeita(
  context: CtxNucleo,
  dealId: string,
  motivo: string,
) {
  const db = context.supabase as unknown as SupabaseClient;
  const para = (process.env["FATURAMENTO_EMAIL"] ?? "").trim() || FATURAMENTO_EMAIL;
  const [{ data: negocio }, { data: eu }, { data: aviso }] = await Promise.all([
    db
      .from("deals")
      .select("nome, amount, companies:company_id(nome)")
      .eq("id", dealId)
      .maybeSingle(),
    db.from("profiles").select("full_name, email").eq("id", context.userId).maybeSingle(),
    // Cortesia: a venda tinha ido também para a Talita.
    db
      .from("deal_activities")
      .select("descricao")
      .eq("deal_id", dealId)
      .like("descricao", "E-mail da venda enviado%")
      .order("occurred_at", { ascending: false })
      .limit(1),
  ]);
  const d = negocio as { nome: string | null; companies: { nome: string | null } | null } | null;
  const quem = eu as { full_name: string | null; email: string | null } | null;
  const eraCortesia = ((aviso ?? []) as Array<{ descricao: string }>)[0]?.descricao.includes(
    CORTESIA_EMAIL,
  );
  const copia = txt(quem?.email);
  const esc = (t: string) =>
    t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const nome = d?.nome ?? "Negócio";
  const enviado = await enviarEmailInterno({
    para: eraCortesia ? [para, CORTESIA_EMAIL] : [para],
    assunto: `Venda desfeita: ${nome}`,
    titulo: "Venda desfeita — não faturar",
    corpoHtml: `<p>A venda <strong>${esc(nome)}</strong>${d?.companies?.nome ? ` (${esc(d.companies.nome)})` : ""} foi desfeita no Compass por ${esc(quem?.full_name ?? "alguém do time")} e voltou a ser um negócio em aberto.</p><p><strong>Motivo:</strong> ${esc(motivo)}</p><p>Desconsidere o e-mail da venda enviado antes. Se ela voltar a ser ganha, um novo e-mail de venda chega.</p>`,
    link: `/negocio/${dealId}`,
    botao: "Abrir no Compass",
    de: { nome: txt(quem?.full_name), email: copia },
    ...(copia ? { ...(copia !== para ? { cc: [copia] } : {}), replyTo: copia } : {}),
  });
  await db.from("deal_activities").insert({
    deal_id: dealId,
    tipo: "nota",
    descricao: enviado
      ? `Faturamento avisado de que a venda foi desfeita (${para}${eraCortesia ? ` e ${CORTESIA_EMAIL}` : ""})`
      : "Falha ao avisar o faturamento de que a venda foi desfeita",
    author_id: context.userId,
  } as never);
}
