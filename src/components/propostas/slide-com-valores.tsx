import { useEffect, useMemo, useRef, useState } from "react";
import type { CampoDeValor } from "@/lib/propostas/render";
import { corLegivel, type Rgb } from "@/lib/propostas/cor-legivel";
import { recortarSlide, type RecorteDoSlide } from "@/lib/propostas/recorte-slide";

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

/**
 * A cor média do fundo da imagem atrás de cada valor. Lê a imagem por uma
 * cópia com CORS; se o servidor não deixar, fica sem medir (cor original).
 */
function useFundosDosCampos(src: string, campos: CampoDeValor[] | undefined) {
  const [fundos, setFundos] = useState<Array<Rgb | null>>([]);
  // Só a posição importa: digitar o valor não mede de novo.
  const posicoes = (campos ?? []).map((c) => `${c.x},${c.y},${c.w},${c.h}`).join("|");
  useEffect(() => {
    if (!campos?.length || typeof document === "undefined") return;
    let vivo = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const W = 320;
        const H = Math.round((W * img.naturalHeight) / Math.max(img.naturalWidth, 1)) || 180;
        const cv = document.createElement("canvas");
        cv.width = W;
        cv.height = H;
        const g = cv.getContext("2d", { willReadFrequently: true });
        if (!g) return;
        g.drawImage(img, 0, 0, W, H);
        const medidos = campos.map((c) => {
          const x = Math.max(0, Math.floor((c.x / 100) * W));
          const y = Math.max(0, Math.floor((c.y / 100) * H));
          const w = Math.max(1, Math.min(W - x, Math.ceil((c.w / 100) * W)));
          const h = Math.max(1, Math.min(H - y, Math.ceil((c.h / 100) * H)));
          const d = g.getImageData(x, y, w, h).data;
          let r = 0;
          let gg = 0;
          let b = 0;
          const n = d.length / 4;
          for (let k = 0; k < d.length; k += 4) {
            r += d[k];
            gg += d[k + 1];
            b += d[k + 2];
          }
          return n ? ([r / n, gg / n, b / n] as Rgb) : null;
        });
        if (vivo) setFundos(medidos);
      } catch {
        /* imagem sem CORS: mantém as cores originais */
      }
    };
    img.src = src;
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, posicoes]);
  return fundos;
}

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
  recorte,
  onEditar,
  onCarregou,
}: {
  src: string;
  alt: string;
  campos?: CampoDeValor[];
  /** Linhas e colunas da tabela escondidas: o slide é remontado sem elas. */
  recorte?: RecorteDoSlide | null;
  onEditar?: (indice: number, texto: string) => void;
  onCarregou?: () => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const temCampos = !!campos?.length;
  useFontesDosSlides(temCampos);
  const fundos = useFundosDosCampos(src, campos);
  const recortado = useMemo(() => recortarSlide(campos, recorte), [campos, recorte]);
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
        {recortado ? (
          // Slide remontado em faixas da mesma imagem, sem as linhas/colunas escondidas.
          <div role="img" aria-label={alt} className="absolute inset-0 overflow-hidden">
            {recortado.pecas.map((p, k) => (
              <div
                key={k}
                className="absolute overflow-hidden"
                style={{
                  left: `${p.para.x}%`,
                  top: `${p.para.y}%`,
                  // Um fio a mais em cada peça: sem risco entre duas faixas.
                  width: `calc(${p.para.w}% + 1px)`,
                  height: `calc(${p.para.h}% + 1px)`,
                }}
              >
                <img
                  src={src}
                  alt=""
                  draggable={false}
                  onLoad={k === 0 ? onCarregou : undefined}
                  className="absolute max-w-none"
                  style={{
                    width: `${10000 / p.de.w}%`,
                    height: `${10000 / p.de.h}%`,
                    left: `${(-p.de.x / p.de.w) * 100}%`,
                    top: `${(-p.de.y / p.de.h) * 100}%`,
                  }}
                />
              </div>
            ))}
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            draggable={false}
            onLoad={onCarregou}
            className="absolute inset-0 h-full w-full object-contain"
          />
        )}
        {temCampos &&
          largura > 0 &&
          campos!.map((c, i) => {
            const pos = recortado ? recortado.campos[i] : c;
            if (!pos) return null;
            const estilo: React.CSSProperties = {
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              minWidth: `${pos.w}%`,
              height: `${pos.h}%`,
              fontSize: `${(c.fonte * largura) / 100}px`,
              fontWeight: c.peso,
              // A cor do site, a não ser que o fundo da imagem ali não deixe ler.
              color: fundos[i] ? corLegivel(c.cor, fundos[i]!) : c.cor,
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
