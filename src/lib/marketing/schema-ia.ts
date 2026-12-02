import { zodToJsonSchema } from "zod-to-json-schema";
import { ResultadoIaSchema } from "./modelo";

function estrita(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(estrita);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (k !== "default" && k !== "$schema" && !(k === "format" && v === "uri")) out[k] = estrita(v);
  }
  if (out["type"] === "object" && out["properties"] && typeof out["properties"] === "object") {
    out["required"] = Object.keys(out["properties"]);
    out["additionalProperties"] = false;
  }
  return out;
}

export function esquemaDoPlanoIa(): Record<string, unknown> {
  const convertido = estrita(zodToJsonSchema(ResultadoIaSchema, { $refStrategy: "none" }));
  if (!convertido || typeof convertido !== "object" || Array.isArray(convertido))
    throw new Error("Schema do plano inválido");
  return Object.fromEntries(Object.entries(convertido));
}
