import { useEffect, useRef, useState } from "react";
import type { CampoDeValor } from "@/lib/propostas/render";

/*
 * Slide da apresentação com os valores da proposta por cima.
 *
 * O preço sai em branco na imagem (captura do site) e é escrito aqui, na
 * posição, cor, peso e tamanho originais, com o texto que o comercial pôs na
 * proposta. Com `onEditar`, cada valor vira um campo editável no mesmo lugar.
 * A caixa é sempre 16:9 e cabe no espaço disponível (inclusive tela cheia).
 */

const FONTES =
  "https://fonts.googleapis.com/css2?family=Montserrat:wght@400..800&family=Poppins:wght@300;400;500;600;700;800&display=swap";

function useFontesDosSlides(ligar: boolean) {
  useEffect(() => {
    if (!ligar || typeof document === "undefined") return;
    if (document.querySelector(`link[data-fontes-slides]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = FONTES;
    l.setAttribute("data-fontes-slides", "");
    document.head.appendChild(l);
  }, [ligar]);
}

export function SlideComValores({
  src,
  alt,
  campos,
  onEditar,
  onCarregou,
}: {
  src: string;
  alt: string;
  campos?: CampoDeValor[];
  onEditar?: (indice: number, texto: string) => void;
  onCarregou?: () => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const temCampos = !!campos?.length;
  useFontesDosSlides(temCampos);
  useEffect(() => {
    const el = caixa.current;
    if (!el || !temCampos) return;
    const ro = new ResizeObserver(() => setLargura(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [temCampos]);

  return (
    <div className="absolute inset-0 flex items-center justify-center [container-type:size]">
      <div
        ref={caixa}
        className="relative"
        style={{ width: "min(100cqw, calc(100cqh * 16 / 9))", aspectRatio: "16 / 9" }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          onLoad={onCarregou}
          className="absolute inset-0 h-full w-full object-contain"
        />
        {temCampos &&
          largura > 0 &&
          campos!.map((c, i) => {
            const estilo: React.CSSProperties = {
              left: `${c.x}%`,
              top: `${c.y}%`,
              minWidth: `${c.w}%`,
              height: `${c.h}%`,
              fontSize: `${(c.fonte * largura) / 100}px`,
              fontWeight: c.peso,
              color: c.cor,
              fontFamily: `${c.familia ? `"${c.familia}", ` : ""}Poppins, Arial, sans-serif`,
              justifyContent:
                c.alinhar === "center"
                  ? "center"
                  : c.alinhar === "right"
                    ? "flex-end"
                    : "flex-start",
              lineHeight: 1.1,
            };
            if (!onEditar)
              return (
                <span
                  key={i}
                  className="pointer-events-none absolute flex items-center whitespace-nowrap"
                  style={estilo}
                >
                  {c.texto}
                </span>
              );
            return (
              <input
                key={i}
                value={c.texto}
                onChange={(e) => onEditar(i, e.target.value)}
                aria-label={`Valor ${i + 1} do slide`}
                className="absolute rounded-sm bg-transparent px-0.5 outline-dashed outline-1 outline-amber-400/80 focus:outline-2 focus:outline-amber-400"
                style={{
                  ...estilo,
                  width: `${Math.max(c.w, 4)}%`,
                  textAlign: c.alinhar,
                }}
              />
            );
          })}
      </div>
    </div>
  );
}
