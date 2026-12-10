/*
 * "Faturado": quando a nota de um negócio sai (marcada pelo ADM no quadro,
 * registrada no Compass ou lida da Conta Azul), fica no histórico do negócio
 * e no da empresa, e quem responde pelo negócio é avisado (sino e e-mail).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { emailsDosUsuarios, enviarEmailInterno } from "@/lib/email-interno.server";
import { esc } from "@/lib/esc-html";

const adm = () => supabaseAdmin as unknown as SupabaseClient;

export async function registrarFaturado(opts: {
  dealId: string;
  /** Quem marcou (null quando veio da Conta Azul). */
  autorId: string | null;
  /** Ex.: "NF 1234". */
  detalhe?: string | null;
  /** A Conta Azul já avisa o executivo por conta própria. */
  avisar?: boolean;
}) {
  const db = adm();
  const { data } = await db
    .from("deals")
    .select(
      "id, nome, company_id, amount, executivo_user_id, owner_user_id, companies:company_id(nome)",
    )
    .eq("id", opts.dealId)
    .maybeSingle();
  const d = data as {
    nome: string | null;
    company_id: string | null;
    amount: number | null;
    executivo_user_id: string | null;
    owner_user_id: string | null;
    companies: { nome: string | null } | null;
  } | null;
  if (!d) return;
  const nome = d.nome ?? "Negócio";
  const detalhe = opts.detalhe?.trim() ? ` — ${opts.detalhe.trim()}` : "";
  const agora = new Date().toISOString();
  await Promise.all([
    db.from("deal_activities").insert({
      deal_id: opts.dealId,
      tipo: "faturamento",
      descricao: `Faturado${detalhe}.`,
      author_id: opts.autorId,
      occurred_at: agora,
    }),
    d.company_id
      ? db.from("company_activities").insert({
          company_id: d.company_id,
          tipo: "faturamento",
          descricao: `Negócio "${nome}" faturado${detalhe}.`,
          occurred_at: agora,
          author_id: opts.autorId,
        })
      : Promise.resolve(null),
  ]);
  if (opts.avisar === false) return;
  const responsavel = d.executivo_user_id ?? d.owner_user_id;
  if (!responsavel || responsavel === opts.autorId) return;
  const titulo = `Faturado: ${nome}`;
  const corpo = `${d.companies?.nome ? `${d.companies.nome} · ` : ""}A venda foi faturada${detalhe}.`;
  await db.from("notificacoes").insert({
    user_id: responsavel,
    tipo: "ganho_para_faturar",
    titulo: titulo.slice(0, 200),
    corpo: corpo.slice(0, 2000),
    link: `/negocio/${opts.dealId}`,
    deal_id: opts.dealId,
    criado_por: opts.autorId,
  });
  await enviarEmailInterno({
    para: await emailsDosUsuarios([responsavel]),
    assunto: titulo,
    titulo: "A venda foi faturada",
    corpoHtml: `<p style="margin:0;padding:10px 12px;border-radius:8px;background:#ecfdf5;">${esc(corpo)}</p>`,
    link: `/negocio/${opts.dealId}`,
    botao: "Abrir o negócio",
  });
}
