import {
  brutoDaProposta,
  dataBr,
  moedaBr,
  valoresDosItens,
  mostrarDaProposta,
  nomeParaCliente,
  type ConteudoProposta,
} from "@/lib/propostas/render";

/*
 * Último slide da proposta "só slides" com os valores, no mesmo desenho dos
 * slides de investimento da apresentação comercial: fundo claro, título à
 * esquerda, cartão branco com os itens e o cartão azul com o valor, e as
 * informações em blocos embaixo. Tamanhos em cqw (largura do slide), para
 * escalar igual na página e em tela cheia.
 */
export function SlideDeInvestimento({ c }: { c: ConteudoProposta }) {
  const valores = valoresDosItens(c);
  const somados = !!c.totais.impostosSomados;
  const bruto = brutoDaProposta(c);
  const m = mostrarDaProposta(c);
  // Sem "impostos e bruto" escolhido, o slide mostra só o líquido.
  const temImpostos = !c.semTotal && m.impostos && c.totais.impostos > 0;
  // O cliente paga o bruto (a nota): é o valor em destaque quando os impostos
  // vão somados; o líquido (serviços) e os impostos ficam nos blocos de baixo.
  const destaqueBruto = somados && temImpostos;
  const blocos = [
    c.pagamento ? { rotulo: "Pagamento", valor: c.pagamento } : null,
    c.validadeAte ? { rotulo: "Validade", valor: `Até ${dataBr(c.validadeAte)}` } : null,
    temImpostos
      ? destaqueBruto
        ? { rotulo: "Valor dos serviços (líquido)", valor: moedaBr(c.totais.final) }
        : { rotulo: "Valor bruto (nota fiscal)", valor: moedaBr(bruto) }
      : null,
    temImpostos
      ? {
          rotulo: somados ? "Impostos" : "Impostos retidos",
          valor: moedaBr(c.totais.impostos),
        }
      : null,
  ].filter((b): b is { rotulo: string; valor: string } => !!b);

  return (
    <div className="absolute inset-0 flex items-center justify-center [container-type:size]">
      <div
        className="relative overflow-hidden text-[#0b1437]"
        style={{
          width: "min(100cqw, calc(100cqh * 16 / 9))",
          aspectRatio: "16 / 9",
          background: "linear-gradient(160deg, #f7f9fc 0%, #eef3fb 55%, #e3ecf9 100%)",
          fontFamily: "Poppins, Montserrat, Arial, sans-serif",
        }}
      >
        <div
          className="absolute inset-0 flex flex-col justify-center [container-type:inline-size]"
          style={{ padding: "4.5% 4%" }}
        >
          {/* Título, como "NR-1 aplicada às Lideranças · INVESTIMENTO E ESCOPO" */}
          <div className="flex items-baseline gap-[1.2cqw]">
            <h2 style={{ fontSize: "3.3cqw" }} className="font-bold leading-none tracking-tight">
              Investimento
            </h2>
            <span
              style={{ fontSize: "0.95cqw", letterSpacing: "0.18em" }}
              className="font-semibold uppercase text-[#0f9b7a]"
            >
              Proposta {c.cliente?.empresa ? `· ${c.cliente.empresa}` : ""}
            </span>
          </div>

          {/* Cartão branco: itens à esquerda, valor no cartão azul à direita */}
          <div
            className="mt-[2.2cqw] flex gap-[2.5cqw] rounded-[1.6cqw] bg-white shadow-[0_1cqw_3cqw_-1cqw_rgba(5,16,76,0.18)]"
            style={{ padding: "2.4cqw" }}
          >
            <div className="min-w-0 flex-1">
              <p
                style={{ fontSize: "0.9cqw", letterSpacing: "0.18em" }}
                className="font-semibold uppercase text-[#0f9b7a]"
              >
                O que está incluído
              </p>
              <ul className="mt-[1cqw] space-y-[0.9cqw]">
                {c.itens.map((i, k) => (
                  <li key={k} className="flex items-baseline gap-[0.8cqw]">
                    <span style={{ fontSize: "1.3cqw" }} className="text-[#0f9b7a]">
                      ✓
                    </span>
                    <span className="min-w-0 flex-1">
                      <span style={{ fontSize: "1.65cqw" }} className="block font-medium">
                        {nomeParaCliente(i)}
                      </span>
                      {i.descricao && (
                        <span
                          style={{ fontSize: "1.05cqw" }}
                          className="line-clamp-3 leading-snug text-[#4b5675]"
                        >
                          {i.descricao}
                        </span>
                      )}
                      <span style={{ fontSize: "1.1cqw" }} className="block text-[#4b5675]">
                        {i.quantidade.toLocaleString("pt-BR")}{" "}
                        {i.quantidade === 1 ? "unidade" : "unidades"}
                        {i.desconto_rotulo && !/^0(%|,00)?$|^—$/.test(i.desconto_rotulo)
                          ? ` · desconto ${i.desconto_rotulo}`
                          : ""}
                        {m.totalItem && (
                          <>
                            {" · "}
                            <strong className="font-semibold text-[#0b1437]">
                              {moedaBr(
                                (destaqueBruto ? valores[k]?.bruto : valores[k]?.liquido) ?? 0,
                              )}
                            </strong>
                          </>
                        )}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div
              className="flex w-[44%] shrink-0 flex-col justify-center rounded-[1.4cqw] text-white"
              style={{
                padding: "2.2cqw 2.4cqw",
                background: "linear-gradient(135deg, #06155a 0%, #0d2b8f 55%, #1d46c8 100%)",
                boxShadow: "0 1cqw 2.5cqw -1cqw rgba(5,16,76,0.45)",
              }}
            >
              <span
                style={{ fontSize: "0.85cqw", letterSpacing: "0.16em", padding: "0.35cqw 1cqw" }}
                className="self-start rounded-full border border-white/50 font-medium uppercase"
              >
                {c.semTotal
                  ? "Opções para escolha"
                  : !m.total
                    ? "Condições"
                    : destaqueBruto
                      ? "Valor total (nota fiscal)"
                      : temImpostos
                        ? "Valor total líquido"
                        : "Valor total"}
              </span>
              {c.semTotal ? (
                <p style={{ fontSize: "1.6cqw" }} className="mt-[1.2cqw] font-semibold">
                  O valor final é o da opção escolhida.
                </p>
              ) : !m.total ? null : (
                <p
                  style={{ fontSize: "3.6cqw" }}
                  className="mt-[1cqw] font-bold leading-none tabular-nums"
                >
                  {moedaBr(destaqueBruto ? bruto : c.totais.final)}
                </p>
              )}
              {c.pagamento && (
                <p style={{ fontSize: "1.3cqw" }} className="mt-[0.9cqw] font-medium text-white/90">
                  {c.pagamento}
                </p>
              )}
              {temImpostos && (
                <p style={{ fontSize: "1.05cqw" }} className="mt-[1.4cqw] text-white/75">
                  {somados
                    ? `Serviços ${moedaBr(c.totais.final)} + impostos ${moedaBr(c.totais.impostos)}`
                    : "Já descontados os impostos retidos"}
                </p>
              )}
            </div>
          </div>

          {/* Blocos de informação, como carga horária / modalidade / público */}
          {blocos.length > 0 && (
            <div
              className="mt-[1.6cqw] grid gap-[1.2cqw]"
              style={{ gridTemplateColumns: `repeat(${blocos.length}, minmax(0, 1fr))` }}
            >
              {blocos.map((b) => (
                <div
                  key={b.rotulo}
                  className="rounded-[1cqw] bg-white/80"
                  style={{ padding: "1cqw 1.4cqw" }}
                >
                  <p
                    style={{ fontSize: "0.8cqw", letterSpacing: "0.14em" }}
                    className="uppercase text-[#4b5675]"
                  >
                    {b.rotulo}
                  </p>
                  <p style={{ fontSize: "1.35cqw" }} className="mt-[0.3cqw] font-semibold">
                    {b.valor}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
