# Campaign generator

- `mkt_planos`/`mkt_argumentos` and `plano_id` links use authenticated RLS; only managers approve/publish, and content edits invalidate approval, to prevent unreviewed publication.
- Schemas live in `modelo.ts`; stage-two checks and record assembly live in `etapa2.ts`; actions expose Schema + Nucleo through the generator/comment functions, so the assistant can reuse screen actions.
- AI uses only valid approved arguments, cited catalog products and future classes via the Gateway SDK; Zod validates the completed response, so unsupported conditions are not silently accepted.
- `mkt_publicar_etapa2` wraps the existing email publication atomically with keyed WhatsApp drafts and disabled automations; non-drafts and automations with execution history are skipped, to avoid duplicates or changing live workflows.
- Reuse `email_segmento_leads`, `../email-marketing/regras.ts`, the shared condition editor and `renderEmail`; the generator must never send, schedule or introduce another delivery engine.
- `referencias_whatsapp` preserves existing illustrative templates without publishing campaigns; untranslatable email audiences become an empty phone audience, never a broad filter.
- Tasks resolve company CS/commercial owners explicitly; nurture uses existing waits/branches and checks received responses, opt-outs and open/newly won deals before each email; unsupported WhatsApp interest triggers remain pending.
- Comments and review transitions lock the plan; open blocking comments prevent approval/publication, and returning a plan requires an atomic comment/status change.
- `schema-ia.ts` adapts Zod into strict Responses JSON schema (all keys required, no extra properties, omit unsupported `uri` format); validate the completed result again with Zod to retain URL validation.
