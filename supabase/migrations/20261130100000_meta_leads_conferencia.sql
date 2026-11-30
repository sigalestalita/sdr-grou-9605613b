-- Leads do Meta direto no Compass: conferência a cada 10 minutos.
-- Lê os leads recentes de todos os formulários ativos da página e grava os que
-- o webhook não trouxe (src/lib/meta-leads.server.ts, recuperarLeadsDoMeta).
-- Sem META_LEADS_PAGE_TOKEN configurado, o gancho responde sem fazer nada.
SELECT cron.unschedule('meta-leads-conferencia') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'meta-leads-conferencia');
SELECT cron.schedule('meta-leads-conferencia', '*/10 * * * *', $$
  SELECT net.http_post(
    url := 'https://project--773e2ce3-3b97-4224-ac14-c22657fc102a.lovable.app/api/public/hooks/meta-leads?token=' || (SELECT value->>'token' FROM public.cs_settings WHERE key = 'email_inbound'),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);
