CREATE TABLE IF NOT EXISTS public.cache_calculos (
  chave text PRIMARY KEY,
  impressao text NOT NULL,
  valor jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cache_calculos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cache_calculos FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.cs_cadencia_impressao()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT md5(concat_ws('|',
    (SELECT concat(count(*), ':', max(updated_at)) FROM cs_clients),
    (SELECT concat(count(*), ':', max(created_at)) FROM cs_signal_snapshots),
    (SELECT md5(coalesce(string_agg(signal::text, '' ORDER BY id), '')) FROM cs_signal_snapshots
      WHERE week_start = (SELECT max(week_start) FROM cs_signal_snapshots)),
    (SELECT concat(count(*), ':', max(created_at)) FROM cs_timeline_events),
    (SELECT count(*)::text FROM cs_client_tags),
    (SELECT concat(count(*), ':', max(updated_at)) FROM cs_masterclass_participations),
    (SELECT concat(count(*), ':', max(updated_at)) FROM cs_contacts),
    (SELECT concat(count(*), ':', max(updated_at)) FROM cs_cadence_tasks),
    (SELECT concat(count(*), ':', max(updated_at)) FROM profiles),
    (SELECT max(updated_at)::text FROM cs_settings),
    (SELECT concat(count(*), ':', max(updated_at)) FROM companies WHERE tipo_lead::text = 'consultoria')
  ));
$$;