# Campaign generator

- `mkt_planos`/`mkt_argumentos` and `plano_id` links use authenticated RLS; only managers approve/publish, and content edits invalidate approval, to prevent unreviewed publication.
- Schemas, checks and record assembly live in `modelo.ts`; actions expose Schema + Nucleo through `../marketing-gerador.functions.ts`, so the assistant can reuse screen actions.
- AI uses only valid approved arguments, cited catalog products and future classes via the Gateway SDK; Zod validates the completed response, so unsupported conditions are not silently accepted.
- `mkt_publicar_plano` locks and publishes atomically into existing email tables with durable keyed ids; only drafts can be updated, and frozen campaigns and their shared audiences are skipped, to avoid duplicates and changing live audiences.
- Reuse `email_segmento_leads`, `../email-marketing/regras.ts`, the shared condition editor and `renderEmail`; the generator must never send, schedule or introduce another delivery engine.
- WhatsApp and task pieces remain descriptive JSON only in stage 1; linked existing WhatsApp templates are references, not newly published messages.- `schema-ia.ts` adapts Zod into strict Responses JSON schema (all keys required, no extra properties, omit unsupported `uri` format); validate the completed result again with Zod to retain URL validation.
