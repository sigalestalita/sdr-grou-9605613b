import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * Ciclo de vida da empresa (lead · oportunidade · cliente · inativo).
 * Por padrão é calculado (recalcular_ciclo_de_vida). Quem conhece a conta pode
 * fixar um valor à mão: fica em companies.lifecycle_manual e vence o cálculo
 * até alguém voltar para o automático. Cada troca vira registro no histórico.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const CICLOS = ["lead", "oportunidade", "cliente", "inativo"] as const;
export type Ciclo = (typeof CICLOS)[number];

export const lerCicloDeVida = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ companyId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sb = context.supabase as Db;
    const [{ data: emp, error }, { data: calc }] = await Promise.all([
      sb
        .from("companies")
        .select(
          "lifecycle, lifecycle_manual, lifecycle_manual_por, lifecycle_manual_em, lifecycle_manual_motivo",
        )
        .eq("id", data.companyId)
        .maybeSingle(),
      sb.rpc("ciclo_de_vida_calculado", { _company: data.companyId }),
    ]);
    if (error) throw new Error(error.message);
    if (!emp) throw new Error("Empresa não encontrada");
    let por: string | null = null;
    if (emp.lifecycle_manual_por) {
      const { data: p } = await sb
        .from("profiles")
        .select("full_name, email")
        .eq("id", emp.lifecycle_manual_por)
        .maybeSingle();
      por = p?.full_name || p?.email || null;
    }
    return {
      atual: (emp.lifecycle as string | null) ?? null,
      calculado: (calc as string | null) ?? null,
      manual: (emp.lifecycle_manual as string | null) ?? null,
      por,
      em: (emp.lifecycle_manual_em as string | null) ?? null,
      motivo: (emp.lifecycle_manual_motivo as string | null) ?? null,
    };
  });

export const definirCicloDeVida = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ciclo: z.enum(CICLOS).nullable(),
        motivo: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { data: r, error } = await (context.supabase as Db).rpc("definir_ciclo_de_vida", {
      _company: data.companyId,
      _ciclo: data.ciclo,
      _motivo: data.motivo || null,
    });
    if (error) throw new Error(error.message);
    return { ciclo: (r as string | null) ?? null };
  });
