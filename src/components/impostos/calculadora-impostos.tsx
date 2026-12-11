import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { aplicarImpostos, consultarCnpj, dadosImpostos } from "@/lib/impostos.functions";
import {
  calcularSobreLiquido,
  CATEGORIAS_ESPECIAIS_ISS,
  CLASSIFICACOES,
  ehPortoAlegre,
  REGIMES,
  tipoPessoaDoDocumento,
  type Regime,
} from "@/lib/impostos/calculo";
import { moedaBr } from "@/lib/propostas/render";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const ROTULO = Object.fromEntries(CLASSIFICACOES.map((c) => [c.v, c.rotulo]));

/**
 * Calculadora de impostos retidos (a mesma que o comercial usava à parte).
 * Os itens já vêm com a classificação fiscal do catálogo; aqui só se
 * confirma o cliente: CPF/CNPJ, regime, município e a categoria especial de
 * ISS (só Porto Alegre). "Usar na proposta" grava no negócio.
 */
export function CalculadoraImpostos({
  dealId,
  onClose,
}: {
  dealId: string;
  onClose: () => void;
  /** Não usado: o valor dos itens já é o líquido (regra de 08/12/2026). */
  podeAlterarPreco?: boolean;
}) {
  const qc = useQueryClient();
  const dadosFn = useServerFn(dadosImpostos);
  const cnpjFn = useServerFn(consultarCnpj);
  const aplicarFn = useServerFn(aplicarImpostos);
  const { data } = useQuery({
    queryKey: ["impostos", dealId],
    queryFn: () => dadosFn({ data: { dealId } }),
  });
  const [doc, setDoc] = useState("");
  const [tipo, setTipo] = useState<"CPF" | "CNPJ">("CNPJ");
  const [regime, setRegime] = useState<Regime | "">("");
  const [municipio, setMunicipio] = useState("");
  const [especial, setEspecial] = useState<boolean | null>(null);
  const [receita, setReceita] = useState<string | null>(null);
  // Itens sem imposto (posição na lista): ex.: licença fora, só a certificação retém.
  const [semImposto, setSemImposto] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!data) return;
    const u = data.ultimoCliente;
    setDoc(u?.documento || data.documento);
    setTipo(u?.tipoPessoa ?? data.tipoPessoa);
    setRegime(u?.regime ?? data.empresa?.regime_tributario ?? "");
    setMunicipio(u?.municipio ?? data.empresa?.cidade ?? "");
    setEspecial(u?.categoriaEspecialIss ?? data.empresa?.iss_categoria_especial ?? null);
    setSemImposto(new Set(data.semImposto ?? []));
  }, [data]);

  const poa = ehPortoAlegre(municipio);
  const cliente = {
    tipoPessoa: tipo,
    regime: regime || null,
    municipio: municipio || null,
    categoriaEspecialIss: poa ? !!especial : false,
  };
  const r = useMemo(
    () =>
      data
        ? calcularSobreLiquido(
            data.itens.map((i, k) => (semImposto.has(k) ? { ...i, semImposto: true } : i)),
            cliente,
            data.regras,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, tipo, regime, municipio, especial, semImposto],
  );
  const alternarItem = (k: number) =>
    setSemImposto((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const buscar = useMutation({
    mutationFn: () => cnpjFn({ data: { cnpj: doc } }),
    onSuccess: (x) => {
      setTipo("CNPJ");
      setMunicipio(x.municipio);
      setRegime(x.regime);
      setReceita(
        `${x.razaoSocial} · ${x.municipio}/${x.uf} · ${x.situacao}${x.cnae ? ` · CNAE: ${x.cnae}` : ""}`,
      );
      toast.success(
        "CNPJ consultado. Lucro Real e Isento a Receita não informa: ajuste se for o caso.",
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const aplicar = useMutation({
    mutationFn: () =>
      aplicarFn({
        data: { dealId, cliente: { documento: doc, ...cliente }, semImposto: [...semImposto] },
      }),
    onSuccess: (x) => {
      toast.success(`Impostos de ${moedaBr(x.impostos)} aplicados na proposta`);
      qc.invalidateQueries({ queryKey: ["itens-negocio", dealId] });
      qc.invalidateQueries({ queryKey: ["negocio", dealId] });
      qc.invalidateQueries({ queryKey: ["impostos", dealId] });
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const falta =
    tipo === "CNPJ" && !regime
      ? "Escolha o regime tributário"
      : poa && especial === null
        ? "Responda a categoria especial de ISS"
        : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Impostos da proposta</DialogTitle>
          <DialogDescription>
            O valor dos itens é o líquido (os serviços, o que fica com a Grou). Os impostos que o
            cliente retém são somados por cima: a nota sai com o bruto. Cliente que não retém fica
            com imposto zero.
          </DialogDescription>
        </DialogHeader>
        {!data || !r ? (
          <p className="text-[13px] text-muted-foreground">Carregando…</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px]">CNPJ / CPF do cliente</Label>
                <div className="flex gap-2">
                  <Input
                    value={doc}
                    onChange={(e) => {
                      setDoc(e.target.value);
                      const t = tipoPessoaDoDocumento(e.target.value);
                      if (t) setTipo(t);
                    }}
                    placeholder="00.000.000/0000-00"
                  />
                  <Button
                    variant="outline"
                    disabled={buscar.isPending}
                    onClick={() => buscar.mutate()}
                  >
                    <Search className="mr-1 h-3.5 w-3.5" />{" "}
                    {buscar.isPending ? "Buscando…" : "Buscar"}
                  </Button>
                </div>
                {receita && <p className="text-[11px] text-muted-foreground">{receita}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Tipo</Label>
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-[13px]"
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as "CPF" | "CNPJ")}
                >
                  <option value="CNPJ">Pessoa jurídica (CNPJ)</option>
                  <option value="CPF">Pessoa física (CPF)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Regime tributário</Label>
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-[13px]"
                  value={regime}
                  disabled={tipo === "CPF"}
                  onChange={(e) => setRegime(e.target.value as Regime)}
                >
                  <option value="">Selecione</option>
                  {REGIMES.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px]">Município do tomador</Label>
                <Input
                  value={municipio}
                  onChange={(e) => setMunicipio(e.target.value)}
                  placeholder="Ex.: Porto Alegre"
                />
              </div>
            </div>

            {poa && tipo === "CNPJ" && (
              <div
                className={`space-y-2 rounded-lg border p-3 ${especial === null ? "border-destructive" : ""}`}
              >
                <p className="text-[13px] font-medium">
                  O tomador é categoria especial de ISS em Porto Alegre?
                </p>
                <div className="flex gap-4 text-[13px]">
                  {[true, false].map((v) => (
                    <label key={String(v)} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        checked={especial === v}
                        onChange={() => setEspecial(v)}
                      />{" "}
                      {v ? "Sim" : "Não"}
                    </label>
                  ))}
                </div>
                <details className="text-[11px] text-muted-foreground">
                  <summary className="cursor-pointer">Quem é categoria especial</summary>
                  <ol className="mt-1 list-decimal pl-5">
                    {CATEGORIAS_ESPECIAIS_ISS.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ol>
                </details>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[11px] text-muted-foreground">
                Desmarque o item que não deve ter imposto (ex.: a licença, quando só a certificação
                retém).
              </p>
              {r.itens.map((i, idx) => (
                <div
                  key={idx}
                  className={`rounded-md border p-2.5 text-[12px] ${semImposto.has(idx) ? "bg-muted/40 opacity-80" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2 font-medium">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={!semImposto.has(idx)}
                        onChange={() => alternarItem(idx)}
                        aria-label={`Calcular imposto de ${i.nome}`}
                      />
                      <span>
                        {i.nome}
                        <span className="block text-[10.5px] font-normal text-muted-foreground">
                          {semImposto.has(idx) ? "Sem imposto" : "Calcular imposto"}
                        </span>
                      </span>
                    </label>
                    <span className="tabular-nums">{moedaBr(i.bruto)}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {i.classificacao
                      ? ROTULO[i.classificacao]
                      : "Sem classificação fiscal (o ADM define no catálogo)"}{" "}
                    · {i.regra}
                  </p>
                  {i.impostos.map((l) => (
                    <div key={l.imposto} className="flex justify-between text-muted-foreground">
                      <span>
                        {l.imposto} ({l.aliquota.toLocaleString("pt-BR")}%)
                      </span>
                      <span className="tabular-nums">{moedaBr(l.valor)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <dl className="space-y-1 rounded-lg bg-muted/60 p-3 text-[13px]">
              <div className="flex justify-between">
                <dt>Valor dos serviços (líquido, fica com a Grou)</dt>
                <dd className="tabular-nums">{moedaBr(r.liquido)}</dd>
              </div>
              {r.porImposto.map((l) => (
                <div key={l.imposto} className="flex justify-between text-muted-foreground">
                  <dt>{l.imposto}</dt>
                  <dd className="tabular-nums">+ {moedaBr(l.valor)}</dd>
                </div>
              ))}
              <div className="flex justify-between">
                <dt>Impostos ({r.aliquotaEfetiva.toLocaleString("pt-BR")}% do bruto)</dt>
                <dd className="tabular-nums">+ {moedaBr(r.impostos)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Valor bruto (nota fiscal)</dt>
                <dd className="tabular-nums">{moedaBr(r.bruto)}</dd>
              </div>
            </dl>
            {r.semClassificacao > 0 && (
              <p className="text-[12px] text-destructive">
                {r.semClassificacao} item(ns) sem classificação fiscal ficaram fora do cálculo.
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          {falta && (
            <span className="mr-auto self-center text-[12px] text-destructive">{falta}</span>
          )}
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button disabled={!r || !!falta || aplicar.isPending} onClick={() => aplicar.mutate()}>
            {aplicar.isPending ? "Aplicando…" : "Usar na proposta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
