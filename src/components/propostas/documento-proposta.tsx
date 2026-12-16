import grouLogo from "@/assets/grou-logo.png";
import {
  blocos,
  creditosDoItem,
  dataBr,
  valorPorCredito,
  moedaBr,
  trechos,
  brutoDaProposta,
  valoresDosItens,
  mostrarDaProposta,
  nomeParaCliente,
  type ConteudoProposta,
} from "@/lib/propostas/render";

/*
 * A proposta como o cliente vê: mesma estrutura do PDF do RD (faixa colorida,
 * logo e dados da Grou, título, condições, tabela de itens, total, seções,
 * rodapé). É o mesmo componente na prévia, na página pública e na impressão
 * (Salvar como PDF do navegador), sempre em fundo branco.
 */
export function DocumentoProposta({
  c,
  numero,
  versao,
}: {
  c: ConteudoProposta;
  numero?: number;
  versao?: number;
}) {
  return (
    <article className="proposta-doc mx-auto w-full max-w-[820px] bg-white px-6 py-8 text-[13px] leading-relaxed text-[#333] sm:px-12 sm:py-10">
      <div className="h-1 w-full rounded-full" style={{ background: c.cor }} />
      <header className="mt-8 flex flex-wrap items-start justify-between gap-4">
        <img src={grouLogo} alt="Grou" className="h-11 w-auto" />
        <div className="text-right text-[11px] leading-snug text-[#666]">
          <p className="font-semibold uppercase tracking-wide text-[#444]">
            Grou Inovação para Gestão de Pessoas Ltda
          </p>
          <p>06.934.208/0001-64</p>
          <p>(51) 3062-3373</p>
        </div>
      </header>

      <div className="mt-10 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[26px] font-bold tracking-tight text-[#1a1a1a]">{c.titulo}</h1>
        {numero != null && (
          <p className="text-[11px] text-[#888]">
            Nº {numero}
            {versao && versao > 1 ? ` · versão ${versao}` : ""} · {dataBr(c.emitidaEm)}
          </p>
        )}
      </div>

      <Texto texto={c.introducao} className="mt-4" />
      <Texto texto={c.condicoes} className="mt-2" />

      <ValoresDaProposta c={c} />

      {c.secoes.map((s, i) => (
        <section key={i} className="mt-8 break-inside-avoid-page">
          <h2 className="text-[15px] font-bold text-[#1a1a1a]">{s.titulo}</h2>
          <Texto texto={s.corpo} className="mt-3" />
        </section>
      ))}

      {c.observacoes && (
        <section className="mt-8">
          <h2 className="text-[15px] font-bold text-[#1a1a1a]">Observações</h2>
          <Texto texto={c.observacoes} className="mt-2" />
        </section>
      )}

      {c.rodape && <Texto texto={c.rodape} className="mt-10 text-[12px]" />}

      <div className="mt-10 h-1 w-full rounded-full opacity-40" style={{ background: c.cor }} />
    </article>
  );
}

/** Tabela de itens e totais da proposta (no documento e no fim da "só slides"). */
export function ValoresDaProposta({ c }: { c: ConteudoProposta }) {
  const valores = valoresDosItens(c);
  // Desde 08/12/2026 os impostos somam aos serviços; as anteriores descontavam.
  const somados = !!c.totais.impostosSomados;
  // O que o comercial escolheu mostrar (15/12/2026). Sem o bruto, o total do
  // item é o líquido.
  const m = mostrarDaProposta(c);
  const totalBruto = m.unitBruto || m.impostos;
  const semImpostos = !m.impostos;
  return (
    <>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-[#ddd] text-left text-[10.5px] font-semibold uppercase tracking-wide text-[#555]">
              <th className="py-2 pr-2">Produto ou serviço</th>
              <th className="px-2 py-2 text-center">Qtd.</th>
              {m.desconto && <th className="px-2 py-2 text-right">Desconto</th>}
              {m.unitLiquido && <th className="px-2 py-2 text-right">Valor unitário líquido</th>}
              {m.unitBruto && <th className="px-2 py-2 text-right">Valor unitário bruto</th>}
              {m.totalItem && (
                <th className="py-2 pl-2 text-right">
                  {totalBruto ? "Total bruto" : "Total líquido"}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {c.itens.map((i, idx) => (
              <tr key={idx} className="border-b border-[#eee] align-top">
                <td className="py-3 pr-2 font-semibold text-[#222]">
                  {nomeParaCliente(i)}
                  {i.descricao && (
                    <span className="mt-0.5 block whitespace-pre-line text-[12px] font-normal leading-snug text-[#555]">
                      {i.descricao}
                    </span>
                  )}
                  <CreditoUnitario
                    creditos={i.creditos ?? creditosDoItem(i.nome, i.quantidade)}
                    valor={valorPorCredito({
                      ...i,
                      creditos: i.creditos ?? creditosDoItem(i.nome, i.quantidade),
                    })}
                  />
                </td>
                <td className="px-2 py-3 text-center tabular-nums">
                  {i.quantidade.toLocaleString("pt-BR")}
                </td>
                {m.desconto && (
                  <td className="px-2 py-3 text-right tabular-nums">{i.desconto_rotulo}</td>
                )}
                {m.unitLiquido && (
                  <td className="px-2 py-3 text-right tabular-nums">
                    {moedaBr(valores[idx].liquidoUnit)}
                  </td>
                )}
                {m.unitBruto && (
                  <td className="px-2 py-3 text-right tabular-nums">
                    {moedaBr(somados ? valores[idx].brutoUnit : i.valor_unitario)}
                  </td>
                )}
                {m.totalItem && (
                  <td className="py-3 pl-2 text-right">
                    <span className="font-semibold tabular-nums text-[#222]">
                      {moedaBr(totalBruto ? valores[idx].bruto : valores[idx].liquido)}
                    </span>
                    <span className="block text-[11px] text-[#888]">{i.recorrencia}</span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {c.semTotal ? (
        <div className="mt-4 rounded-lg bg-[#f2f3f5] px-5 py-4 text-[12px] text-[#555]">
          <p className="text-[14px] font-bold text-[#1a1a1a]">Opções para escolha</p>
          <p className="mt-1">
            Cada item acima é uma opção, com o valor bruto e o líquido. O valor final é o da opção
            escolhida.
          </p>
          {c.totais.impostos > 0 && (
            <p className="mt-1">
              {somados
                ? "Valores brutos já incluem os impostos; o líquido é o valor dos serviços."
                : "Valores líquidos já descontam os impostos retidos na fonte."}
            </p>
          )}
        </div>
      ) : !m.total ? null : (
        <div className="mt-4 space-y-1 rounded-lg bg-[#f2f3f5] px-5 py-4">
          {c.totais.desconto > 0 && m.desconto && (
            <Linha rotulo="Descontos" valor={`− ${moedaBr(c.totais.desconto)}`} />
          )}
          {semImpostos ? (
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold text-[#1a1a1a]">Valor total</span>
              <span className="text-[15px] font-bold tabular-nums text-[#1a1a1a]">
                {moedaBr(c.totais.final)}
              </span>
            </div>
          ) : somados ? (
            // Regra de 08/12/2026: o cliente paga o bruto (a nota). Ele vem por
            // último e em destaque; o líquido (serviços) e os impostos vêm antes.
            c.totais.impostos > 0 ? (
              <>
                <Linha rotulo="Valor dos serviços (líquido)" valor={moedaBr(c.totais.final)} />
                <Linha rotulo="Impostos" valor={`+ ${moedaBr(c.totais.impostos)}`} />
                <div className="flex items-center justify-between border-t border-[#dcdee3] pt-2">
                  <span className="text-[15px] font-bold text-[#1a1a1a]">
                    Valor total bruto (nota fiscal)
                  </span>
                  <span className="text-[15px] font-bold tabular-nums text-[#1a1a1a]">
                    {moedaBr(brutoDaProposta(c))}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-bold text-[#1a1a1a]">Valor total</span>
                <span className="text-[15px] font-bold tabular-nums text-[#1a1a1a]">
                  {moedaBr(c.totais.final)}
                </span>
              </div>
            )
          ) : (
            <>
              <Linha rotulo="Valor bruto total" valor={moedaBr(brutoDaProposta(c))} />
              <Linha
                rotulo="Impostos retidos na fonte"
                valor={c.totais.impostos > 0 ? `− ${moedaBr(c.totais.impostos)}` : moedaBr(0)}
              />
              <div className="flex items-center justify-between border-t border-[#dcdee3] pt-2">
                <span className="text-[15px] font-bold text-[#1a1a1a]">Valor total líquido</span>
                <span className="text-[15px] font-bold tabular-nums text-[#1a1a1a]">
                  {moedaBr(c.totais.final)}
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-center justify-between text-[12px] text-[#555]">
      <span>{rotulo}</span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
}

/** Markdown simples (parágrafos, listas, **negrito**, links). */
export function Texto({ texto, className = "" }: { texto: string; className?: string }) {
  if (!texto?.trim()) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {blocos(texto).map((b, i) =>
        b.t === "h" ? (
          <p key={i} className="pt-1 font-bold text-[#1a1a1a]">
            <Inline linha={b.texto} />
          </p>
        ) : b.t === "ul" ? (
          <ul key={i} className="list-disc space-y-1 pl-6">
            {b.itens.map((it, j) => (
              <li key={j} className="whitespace-pre-line">
                <Inline linha={it} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {b.linhas.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                <Inline linha={l} />
              </span>
            ))}
          </p>
        ),
      )}
    </div>
  );
}

function Inline({ linha }: { linha: string }) {
  return (
    <>
      {trechos(linha).map((t, i) =>
        t.t === "b" ? (
          <strong key={i} className="font-semibold text-[#222]">
            {t.v}
          </strong>
        ) : t.t === "link" ? (
          <a
            key={i}
            href={t.v}
            target="_blank"
            rel="noreferrer"
            className="text-[#1d4ed8] underline"
          >
            {t.v}
          </a>
        ) : (
          <span key={i}>{t.v}</span>
        ),
      )}
    </>
  );
}

/** Licença ou pacote PDA: quantos créditos e quanto sai cada um (já com desconto). */
function CreditoUnitario({ creditos, valor }: { creditos: number | null; valor: number | null }) {
  if (!creditos && valor == null) return null;
  return (
    <span className="block text-[11px] font-normal text-[#666]">
      {creditos ? `${creditos.toLocaleString("pt-BR")} créditos` : ""}
      {creditos && valor != null ? " · " : ""}
      {valor != null ? `${moedaBr(valor)} por crédito` : ""}
    </span>
  );
}
