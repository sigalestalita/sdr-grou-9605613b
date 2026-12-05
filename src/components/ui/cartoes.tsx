import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";

/*
 * Cartões sem informação vão para o fim e recolhidos.
 *
 * Nas fichas (negócio, empresa, lead) a coluna lateral enchia de cartões
 * vazios — "Nenhuma proposta", "Ficha não preenchida", "Sem contrato" — e o
 * que tinha conteúdo ficava lá embaixo. Agora cada cartão diz se está vazio
 * (useCartaoVazio, de dentro dele); a coluna põe os vazios no fim, cada um
 * numa linha só que abre com um clique. Quem abre fica aberto (por pessoa,
 * no navegador). Enquanto carrega, o cartão fica onde está.
 */

type Coluna = {
  vazios: Record<string, boolean>;
  marcar: (id: string, vazio: boolean) => void;
  abertos: Record<string, boolean>;
  alternar: (id: string) => void;
};
const CtxColuna = createContext<Coluna | null>(null);
/** Já está dentro de um cartão recolhível (o de dentro não ganha outro botão). */
const CtxDentro = createContext(false);
const CtxCartao = createContext<(vazio: boolean) => void>(() => undefined);

/*
 * O que a pessoa abriu/recolheu fica no navegador (localStorage). Lido de
 * uma loja única e síncrona (useSyncExternalStore): antes cada cartão nascia
 * aberto e só depois de pintar lia o navegador e recolhia — a ficha piscava
 * a cada carregamento (relato de 05/12/2026: "a tela tá dando glitch").
 */
function criarLoja(chave: string) {
  let cache: Record<string, boolean> | null = null;
  const ouvintes = new Set<() => void>();
  const ler = (): Record<string, boolean> => {
    if (cache) return cache;
    try {
      cache = JSON.parse(window.localStorage.getItem(chave) ?? "{}") as Record<string, boolean>;
    } catch {
      cache = {};
    }
    return cache;
  };
  const gravar = (novo: Record<string, boolean>) => {
    cache = novo;
    try {
      window.localStorage.setItem(chave, JSON.stringify(novo));
    } catch {
      /* sem armazenamento: só nesta tela */
    }
    ouvintes.forEach((o) => o());
  };
  const assinar = (o: () => void) => {
    ouvintes.add(o);
    const deOutraAba = (e: StorageEvent) => {
      if (e.key === chave) {
        cache = null;
        o();
      }
    };
    window.addEventListener("storage", deOutraAba);
    return () => {
      ouvintes.delete(o);
      window.removeEventListener("storage", deOutraAba);
    };
  };
  return { ler, gravar, assinar };
}

const VAZIO: Record<string, boolean> = {};
/** Cartões sem informação que a pessoa abriu. */
const lojaAbertos = criarLoja("compass:cartoes-abertos");
/*
 * Cartão com informação também recolhe (pedido de 04/12/2026: "toda e
 * qualquer aba de qualquer ficha deve ser recolhível").
 */
const lojaRecolhidos = criarLoja("compass:cartoes-recolhidos");

function useRecolhido(id: string): [boolean, () => void] {
  const recolhido = useSyncExternalStore(
    lojaRecolhidos.assinar,
    () => !!lojaRecolhidos.ler()[id],
    () => false,
  );
  const alternar = useCallback(() => {
    const todos = { ...lojaRecolhidos.ler() };
    if (todos[id]) delete todos[id];
    else todos[id] = true;
    lojaRecolhidos.gravar(todos);
  }, [id]);
  return [recolhido, alternar];
}

function LinhaRecolhida({
  titulo,
  aviso,
  aberto,
  onClick,
}: {
  titulo: string;
  aviso: string;
  aberto: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-border/80 px-4 py-2 text-left text-[12px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground ${aberto ? "mb-2" : ""}`}
      aria-expanded={aberto}
    >
      <span className="flex items-center gap-1.5">
        {aberto ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        <span className="font-medium">{titulo}</span>
      </span>
      <span className="text-[11px]">{aviso}</span>
    </button>
  );
}

function BotaoRecolher({ onClick, titulo }: { onClick: () => void; titulo: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Recolher ${titulo}`}
      aria-label={`Recolher ${titulo}`}
      className="absolute -right-2 -top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground hover:opacity-100 focus-visible:opacity-100 group-hover/recolhivel:opacity-100"
    >
      <ChevronUp className="h-3 w-3" />
    </button>
  );
}

/**
 * Qualquer bloco de ficha que pode recolher (fora de uma ColunaDeCartoes, ou
 * um painel solto). Dentro de um Cartao, não faz nada: o Cartao já recolhe.
 */
export function Recolhivel({
  id,
  titulo,
  children,
}: {
  id: string;
  titulo: string;
  children: ReactNode;
}) {
  const dentro = useContext(CtxDentro);
  const [recolhido, alternar] = useRecolhido(id);
  if (dentro) return <>{children}</>;
  return (
    <CtxDentro.Provider value={true}>
      <div className="group/recolhivel relative min-w-0">
        {recolhido ? (
          <LinhaRecolhida
            titulo={titulo}
            aviso="recolhido · abrir"
            aberto={false}
            onClick={alternar}
          />
        ) : (
          <>
            <BotaoRecolher onClick={alternar} titulo={titulo} />
            {children}
          </>
        )}
      </div>
    </CtxDentro.Provider>
  );
}

/** Coluna de cartões: os vazios descem e ficam recolhidos. */
export function ColunaDeCartoes({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const [vazios, setVazios] = useState<Record<string, boolean>>({});
  const abertos = useSyncExternalStore(lojaAbertos.assinar, lojaAbertos.ler, () => VAZIO);
  const marcar = useCallback(
    (id: string, vazio: boolean) => setVazios((v) => (v[id] === vazio ? v : { ...v, [id]: vazio })),
    [],
  );
  const alternar = useCallback((id: string) => {
    const a = lojaAbertos.ler();
    lojaAbertos.gravar({ ...a, [id]: !a[id] });
  }, []);
  const valor = useMemo(
    () => ({ vazios, marcar, abertos, alternar }),
    [vazios, marcar, abertos, alternar],
  );
  return (
    <CtxColuna.Provider value={valor}>
      <div className={`flex flex-col gap-4 ${className}`}>{children}</div>
    </CtxColuna.Provider>
  );
}

/**
 * Um cartão da coluna. `id` identifica o tipo de cartão (o mesmo em todas as
 * fichas, para lembrar se a pessoa deixou aberto); `titulo` aparece na linha
 * recolhida. `vazio` pode vir de fora; senão, o próprio cartão avisa.
 */
export function Cartao({
  id,
  titulo,
  vazio: vazioDeFora,
  children,
}: {
  id: string;
  titulo: string;
  vazio?: boolean;
  children: ReactNode;
}) {
  const col = useContext(CtxColuna);
  const marcarNaColuna = col?.marcar;
  const marcar = useCallback((v: boolean) => marcarNaColuna?.(id, v), [marcarNaColuna, id]);
  useEffect(() => {
    if (vazioDeFora !== undefined) marcar(vazioDeFora);
  }, [vazioDeFora, marcar]);
  const [recolhido, alternar] = useRecolhido(id);
  if (!col)
    return (
      <Recolhivel id={id} titulo={titulo}>
        {children}
      </Recolhivel>
    );
  const vazio = col.vazios[id] === true;
  const aberto = !!col.abertos[id];
  return (
    <CtxCartao.Provider value={marcar}>
      <CtxDentro.Provider value={true}>
        <div style={{ order: vazio ? 1000 : 0 }} className="group/recolhivel relative min-w-0">
          {vazio ? (
            <LinhaRecolhida
              titulo={titulo}
              aviso={aberto ? "recolher" : "sem informação · abrir"}
              aberto={aberto}
              onClick={() => col.alternar(id)}
            />
          ) : recolhido ? (
            <LinhaRecolhida
              titulo={titulo}
              aviso="recolhido · abrir"
              aberto={false}
              onClick={alternar}
            />
          ) : (
            <BotaoRecolher onClick={alternar} titulo={titulo} />
          )}
          {/* Fica montado mesmo recolhido: o cartão continua avisando quando chega dado. */}
          <div className={(vazio && !aberto) || (!vazio && recolhido) ? "hidden" : ""}>
            {children}
          </div>
        </div>
      </CtxDentro.Provider>
    </CtxCartao.Provider>
  );
}

/** De dentro de um cartão: diz se ele está vazio (undefined = ainda carregando). */
export function useCartaoVazio(vazio: boolean | undefined) {
  const marcar = useContext(CtxCartao);
  useEffect(() => {
    if (vazio !== undefined) marcar(vazio);
  }, [vazio, marcar]);
}
