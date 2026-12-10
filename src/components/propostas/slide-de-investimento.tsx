import {
  brutoDaProposta,
  dataBr,
  moedaBr,
  valoresDosItens,
  type ConteudoProposta,
} from "@/lib/propostas/render";

/*
 * Último slide da proposta "só slides" com os valores: o investimento no
 * mesmo formato 16:9 dos slides, em vez de uma tabela embaixo da apresentação.
 * Tamanhos em cqw (largura do slide) para escalar igual em tela cheia.
 */
export function SlideDeInvestimento({ c }: { c: ConteudoProposta }) {
  const valores = valoresDosItens(c);
  const somados = !!c.totais.impostosSomados;
  const bruto = brutoDaProposta(c);
  return (
    <div className="absolute inset-0 flex items-center justify-center [container-type:size]">
      <div
        className="relative overflow-hidden text-white"
        style={{
          width: "min(100cqw, calc(100cqh * 16 / 9))",
          aspectRatio: "16 / 9",
          background: "linear-gradient(135deg, #05104c 0%, #0b2a8a 60%, #1d4ed8 100%)",
          fontFamily: "Poppins, Montserrat, Arial, sans-serif",
        }}
      >
        <div
          className="absolute inset-0 flex flex-col [container-type:inline-size]"
          style={{ padding: "5.5% 7%" }}
        >
          <p
            style={{ fontSize: "1.5cqw", letterSpacing: "0.25em" }}
            className="font-semibold uppercase text-white/70"
          >
            Proposta
          </p>
          <h2 style={{ fontSize: "4.2cqw" }} className="font-bold leading-tight">
            Investimento
          </h2>
          <div className="mt-[3%] flex-1 space-y-[1.2%] overflow-hidden">
            {c.itens.map((i, k) => (
              <div
                key={k}
                className="flex items-baseline justify-between gap-4 border-b border-white/15 pb-[1%]"
                style={{ fontSize: "1.9cqw" }}
              >
                <span className="font-medium">
                  {i.nome}
                  {i.quantidade !== 1 && (
                    <span className="text-white/70">
                      {" "}
                      · {i.quantidade.toLocaleString("pt-BR")}x
                    </span>
                  )}
                  {i.desconto_rotulo && i.desconto_rotulo !== "0%" && i.desconto_rotulo !== "—" && (
                    <span className="text-white/70"> · desconto {i.desconto_rotulo}</span>
                  )}
                </span>
                <span className="whitespace-nowrap font-semibold tabular-nums">
                  {moedaBr(valores[k]?.liquido ?? 0)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-[2%] flex items-end justify-between gap-6">
            <div style={{ fontSize: "1.45cqw" }} className="space-y-[0.4em] text-white/80">
              {!c.semTotal && c.totais.impostos > 0 && (
                <>
                  <p>Valor bruto total: {moedaBr(bruto)}</p>
                  <p>
                    {somados ? "Impostos" : "Impostos retidos na fonte"}:{" "}
                    {moedaBr(c.totais.impostos)}
                  </p>
                </>
              )}
              {c.pagamento && <p>Pagamento: {c.pagamento}</p>}
              {c.validadeAte && <p>Válida até {dataBr(c.validadeAte)}</p>}
            </div>
            {c.semTotal ? (
              <p style={{ fontSize: "2.2cqw" }} className="text-right font-semibold">
                Escolha uma das opções
              </p>
            ) : (
              <div className="text-right">
                <p style={{ fontSize: "1.5cqw" }} className="text-white/70">
                  Valor total líquido
                </p>
                <p
                  style={{ fontSize: "5cqw" }}
                  className="font-extrabold leading-none tabular-nums text-[#f5b700]"
                >
                  {moedaBr(c.totais.final)}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
