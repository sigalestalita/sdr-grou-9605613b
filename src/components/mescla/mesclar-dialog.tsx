import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Combine, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCurrentRole } from "@/lib/use-role";
import { podeMesclarRegistro, type Entidade } from "@/lib/mescla/regras";
import {
  buscarParaMesclar,
  euPossoMesclar,
  mesclarRegistros,
  previaDaMescla,
  situacaoDaMescla,
  type CandidatoMescla,
  type PreviaMescla,
} from "@/lib/mescla.functions";

const TITULO: Record<Entidade, string> = {
  empresa: "empresa",
  contato: "contato",
  negocio: "negócio",
};

export type RegistroMescla = { id: string; nome: string; detalhe?: string };

/**
 * Quem pode mesclar (gestão, administrativo, super admin) vê o botão.
 * Consultoria não oferece o botão de empresa.
 */
export function BotaoMesclar({
  entidade,
  registro,
  selecionados,
  rotulo = "Mesclar",
  ocultar = false,
  className,
}: {
  entidade: Entidade;
  registro?: RegistroMescla | null;
  selecionados?: RegistroMescla[];
  rotulo?: string;
  ocultar?: boolean;
  className?: string;
}) {
  const { roles, teams, loading } = useCurrentRole();
  const fn = useServerFn(euPossoMesclar);
  const { data } = useQuery({
    queryKey: ["posso-mesclar"],
    queryFn: () => fn(),
    staleTime: 60_000,
    enabled: !loading && podeMesclarRegistro({ papeis: roles, times: teams }),
  });
  const [aberto, setAberto] = useState(false);
  if (ocultar || loading) return null;
  if (!podeMesclarRegistro({ papeis: roles, times: teams })) return null;
  if (data && data.pode === false) return null;

  const iniciais = selecionados?.length ? selecionados : registro ? [registro] : [];

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={className ?? "h-8"}
        onClick={() => setAberto(true)}
      >
        <Combine className="mr-1 h-3.5 w-3.5" /> {rotulo}
      </Button>
      {aberto && (
        <DialogoMescla entidade={entidade} iniciais={iniciais} onFechar={() => setAberto(false)} />
      )}
    </>
  );
}

function DialogoMescla({
  entidade,
  iniciais,
  onFechar,
}: {
  entidade: Entidade;
  iniciais: RegistroMescla[];
  onFechar: () => void;
}) {
  const buscarFn = useServerFn(buscarParaMesclar);
  const previaFn = useServerFn(previaDaMescla);
  const mesclarFn = useServerFn(mesclarRegistros);
  const qc = useQueryClient();
  const [escolhidos, setEscolhidos] = useState<RegistroMescla[]>(iniciais);
  const [principalId, setPrincipalId] = useState(iniciais[0]?.id ?? "");
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [previa, setPrevia] = useState<PreviaMescla | null>(null);
  const [soMudancas, setSoMudancas] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setTermo(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);

  const exceto = escolhidos.map((e) => e.id);
  const { data: achados, isFetching } = useQuery({
    queryKey: ["buscar-mescla", entidade, termo, exceto.join(",")],
    queryFn: () => buscarFn({ data: { entidade, q: termo, exceto } }),
    enabled: termo.length >= 2,
  });

  const escolherPrincipal = (id: string) => {
    setPrincipalId(id);
    setPrevia(null);
  };
  const adicionar = (c: CandidatoMescla) => {
    setEscolhidos((lista) => {
      if (lista.some((item) => item.id === c.id)) return lista;
      const proxima = [...lista, c];
      if (!principalId) setPrincipalId(c.id);
      return proxima;
    });
    setPrevia(null);
    setBusca("");
    setTermo("");
  };
  const tirar = (id: string) => {
    setEscolhidos((lista) => lista.filter((item) => item.id !== id));
    if (principalId === id) {
      const outro = escolhidos.find((item) => item.id !== id);
      setPrincipalId(outro?.id ?? "");
    }
    setPrevia(null);
  };

  const secundarios = escolhidos.filter((e) => e.id !== principalId);
  const previaMut = useMutation({
    mutationFn: () =>
      previaFn({ data: { entidade, ficaId: principalId, saiIds: secundarios.map((s) => s.id) } }),
    onSuccess: (r) => setPrevia(r),
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Não foi possível montar a prévia"),
  });
  const confirmar = useMutation({
    mutationFn: () =>
      mesclarFn({ data: { entidade, ficaId: principalId, saiIds: secundarios.map((s) => s.id) } }),
    onSuccess: () => {
      toast.success("Registros mesclados. Os duplicados foram arquivados.");
      void qc.invalidateQueries({ queryKey: ["contatos"] });
      void qc.invalidateQueries({ queryKey: ["negocio"] });
      void qc.invalidateQueries({ queryKey: ["tudo-da-empresa"] });
      void qc.invalidateQueries({ queryKey: ["comercial-pipeline"] });
      void qc.invalidateQueries({ queryKey: ["comercial"] });
      void qc.invalidateQueries({ queryKey: ["resumo-da-conta"] });
      onFechar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível mesclar"),
  });

  const linhas = (previa?.linhas ?? []).filter((l) => (soMudancas ? l.mudou : true));
  const nome = TITULO[entidade];

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Mesclar {nome}s duplicados</DialogTitle>
          <DialogDescription>
            Escolha o registro que fica. O que estiver preenchido nele prevalece; o que estiver
            vazio recebe o valor do outro. Contatos, negócios, itens, propostas e atividades passam
            para ele. Os outros são arquivados, com o histórico de quem mesclou.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-2">
            {escolhidos.length === 0 && (
              <p className="text-[13px] text-muted-foreground">
                Busque os registros duplicados e marque qual é o principal.
              </p>
            )}
            {escolhidos.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-2 rounded-md border border-border px-3 py-2 text-[13px]"
              >
                <input
                  type="radio"
                  name="principal-mescla"
                  className="mt-1"
                  checked={principalId === item.id}
                  onChange={() => escolherPrincipal(item.id)}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{item.nome}</span>
                  {principalId === item.id && (
                    <span className="ml-2 text-[11px] text-primary">principal</span>
                  )}
                  {item.detalhe && (
                    <span className="mt-0.5 block text-[12px] text-muted-foreground">
                      {item.detalhe}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className="text-[12px] text-muted-foreground hover:text-foreground"
                  onClick={() => tirar(item.id)}
                >
                  tirar
                </button>
              </label>
            ))}
          </div>

          <div className="relative">
            <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              className="h-8 pl-8"
              placeholder={`Buscar ${nome} por nome`}
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          {termo.length >= 2 && (
            <ul className="max-h-40 overflow-auto rounded-md border border-border">
              {isFetching && achados == null && (
                <li className="px-3 py-2 text-[12px] text-muted-foreground">Buscando…</li>
              )}
              {(achados ?? []).length === 0 && !isFetching && (
                <li className="px-3 py-2 text-[12px] text-muted-foreground">
                  Nenhum registro ativo.
                </li>
              )}
              {(achados ?? []).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="flex w-full flex-col px-3 py-2 text-left text-[13px] hover:bg-muted/60"
                    onClick={() => adicionar(c)}
                  >
                    <span className="font-medium">{c.nome}</span>
                    {c.detalhe && (
                      <span className="text-[12px] text-muted-foreground">{c.detalhe}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={secundarios.length === 0 || !principalId || previaMut.isPending}
              onClick={() => previaMut.mutate()}
            >
              {previaMut.isPending ? "Montando prévia…" : "Ver prévia"}
            </Button>
            {previa && (
              <button
                type="button"
                className="text-[12px] text-muted-foreground hover:text-foreground"
                onClick={() => setSoMudancas((v) => !v)}
              >
                {soMudancas ? "Ver todos os campos" : "Ver só o que muda"}
              </button>
            )}
          </div>

          {previa && (
            <div className="space-y-2">
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="data-table min-w-full">
                  <thead>
                    <tr>
                      <th>Campo</th>
                      <th>Principal</th>
                      {secundarios.map((s) => (
                        <th key={s.id}>{s.nome}</th>
                      ))}
                      <th>Fica assim</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.length === 0 && (
                      <tr>
                        <td colSpan={3 + secundarios.length} className="text-muted-foreground">
                          Nenhum campo muda. Os vínculos abaixo ainda passam para o principal.
                        </td>
                      </tr>
                    )}
                    {linhas.map((l) => (
                      <tr key={l.campo}>
                        <td className="whitespace-nowrap font-medium">{l.rotulo}</td>
                        <td>{l.principal}</td>
                        {l.secundarios.map((valor, i) => (
                          <td key={`${l.campo}-${i}`}>{valor}</td>
                        ))}
                        <td className={l.mudou ? "font-medium" : undefined}>{l.resultado}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {previa.vinculos.length > 0 && (
                <p className="text-[12px] text-muted-foreground">
                  Passam para o principal:{" "}
                  {previa.vinculos
                    .map((v) => `${v.quantidade} ${v.rotulo.toLowerCase()}`)
                    .join(", ")}
                  .
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              !previa || confirmar.isPending || secundariaInvalida(secundarios.length, principalId)
            }
            onClick={() => confirmar.mutate()}
          >
            {confirmar.isPending ? "Mesclando…" : "Arquivar os duplicados e ficar com o principal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function secundariaInvalida(qtd: number, principalId: string) {
  return qtd === 0 || !principalId;
}

/** Faixa no registro que já foi absorvido por outro. */
export function FaixaArquivado({ entidade, id }: { entidade: Entidade; id: string }) {
  const fn = useServerFn(situacaoDaMescla);
  const { data } = useQuery({
    queryKey: ["situacao-mescla", entidade, id],
    queryFn: () => fn({ data: { entidade, id } }),
    staleTime: 30_000,
  });
  if (!data?.arquivado || !data.principal) return null;
  const nome = <span className="font-medium">{data.principal.nome}</span>;
  return (
    <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px]">
      Este registro foi arquivado porque foi mesclado em{" "}
      {entidade === "empresa" ? (
        <Link
          to="/empresas/$uid"
          params={{ uid: data.principal.id }}
          className="font-medium text-primary hover:underline"
        >
          {data.principal.nome}
        </Link>
      ) : entidade === "negocio" ? (
        <Link
          to="/negocio/$id"
          params={{ id: data.principal.id }}
          className="font-medium text-primary hover:underline"
        >
          {data.principal.nome}
        </Link>
      ) : (
        nome
      )}
      .
    </p>
  );
}
