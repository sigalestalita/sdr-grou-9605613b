import { createFileRoute } from "@tanstack/react-router";

/**
 * Recebe e-mails redirecionados da caixa do time de CS.
 * O serviço de encaminhamento (Zapier/Make/CloudMailin/Resend inbound) chama:
 *   POST /api/public/cs/email-inbound?token=<token do CS>
 * com JSON ou campos de formulário (from_email, from_name, to, cc, subject,
 * text, html, message_id, date, mailbox; opcionais: convite = texto do anexo
 * text/calendar, list_unsubscribe/list_id/precedence = cabeçalhos de lista). Para caixas de webmail (ex.: CipNet),
 * a caixa redireciona para um mailhook do Make, que repassa para cá com
 * "mailbox" fixo da pessoa.
 */
export const Route = createFileRoute("/api/public/cs/email-inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const token =
          url.searchParams.get("token") ?? request.headers.get("x-cs-inbound-token") ?? "";
        const { getInboundToken, storeInboundEmail } = await import("@/lib/cs/integrations.server");
        const expected = await getInboundToken(false);
        if (!expected || token !== expected) {
          return new Response("Unauthorized", { status: 401 });
        }

        /*
         * JSON (Zapier, scripts) ou campos de formulário (mailhook do Make:
         * montar JSON lá quebra com aspas e quebras de linha do texto).
         */
        let body: Record<string, unknown>;
        const tipo = request.headers.get("content-type") ?? "";
        try {
          if (tipo.includes("form")) {
            const form = await request.formData();
            body = {};
            for (const [k, v] of form.entries()) if (typeof v === "string") body[k] = v;
          } else {
            body = (await request.json()) as Record<string, unknown>;
          }
        } catch {
          return new Response("Corpo inválido (JSON ou formulário)", { status: 400 });
        }

        const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : null);
        const arr = (k: string): string[] => {
          const v = body[k];
          if (Array.isArray(v)) return v.map(String);
          if (typeof v === "string")
            return v
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
          return [];
        };

        /*
         * devolver_para: além de gravar, entrega o e-mail na caixa da pessoa
         * (e-mails retidos no redirecionamento; ver devolver-email.server.ts).
         * Anexos chegam como att{n}_name / att{n}_type / att{n}_b64.
         */
        let devolvido: string | null = null;
        const devolverPara = str("devolver_para");
        if (devolverPara) {
          const { podeDevolverPara, devolverEmail } =
            await import("@/lib/cs/devolver-email.server");
          if (!podeDevolverPara(devolverPara))
            return new Response("devolver_para só aceita caixas @grougp.com.br", { status: 400 });
          const anexos: Array<{ nome: string; tipo: string | null; base64: string }> = [];
          for (let i = 1; i <= 10; i++) {
            const b64 = (str(`att${i}_b64`) ?? "").replace(/\s+/g, "");
            if (b64)
              anexos.push({
                nome: str(`att${i}_name`) ?? `anexo-${i}`,
                tipo: str(`att${i}_type`),
                base64: b64,
              });
          }
          try {
            devolvido = await devolverEmail({
              para: devolverPara.trim().toLowerCase(),
              fromEmail: str("from_email") ?? str("from"),
              fromName: str("from_name"),
              to: arr("to"),
              cc: arr("cc"),
              subject: str("subject"),
              text: str("text"),
              html: str("html"),
              date: str("date") ?? str("received_at"),
              anexos,
            });
          } catch (e) {
            const message = e instanceof Error ? e.message : "erro";
            console.error("[cs email devolver]", message);
            // 500: o Make guarda o e-mail na fila e tenta de novo.
            return new Response(`Falha ao devolver: ${message}`, { status: 500 });
          }
        }

        try {
          const result = await storeInboundEmail({
            messageId: str("message_id") ?? str("messageId"),
            from: str("from_email") ?? str("from"),
            fromName: str("from_name"),
            to: arr("to").length ? arr("to") : arr("to_email"),
            cc: arr("cc"),
            subject: str("subject"),
            text: str("text") ?? str("body_text") ?? str("plain"),
            html: str("html") ?? str("body_html"),
            receivedAt: str("received_at") ?? str("date"),
            mailbox: str("mailbox") ?? str("envelope_to"),
            inReplyTo: str("in_reply_to"),
            references: (str("references") ?? "").split(/[\s,]+/).filter((x) => x.includes("@")),
            anexos: (str("anexos") ?? "")
              .split("|")
              .map((x) => x.trim())
              .filter(Boolean),
            convite: str("convite"),
            lista: {
              listUnsubscribe: str("list_unsubscribe"),
              listId: str("list_id"),
              precedence: str("precedence"),
            },
          });
          return Response.json({ ...result, devolvido });
        } catch (e) {
          const message = e instanceof Error ? e.message : "erro";
          console.error("[cs email inbound]", message);
          // Já devolvido à caixa: não faz o Make repetir por causa do registro no CRM.
          if (devolvido)
            return Response.json({ ok: true, devolvido, gravado: false, erro: message });
          return new Response(message, { status: 500 });
        }
      },
    },
  },
});
