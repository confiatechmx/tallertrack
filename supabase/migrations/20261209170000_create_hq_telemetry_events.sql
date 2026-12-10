CREATE TABLE IF NOT EXISTS public.hq_telemetry_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NULL REFERENCES public.empresas(id) ON DELETE SET NULL,
  tipo_evento text NOT NULL CHECK (tipo_evento IN ('POS_CUT_CLOSED', 'ERROR_P1', 'SENTRY_ERROR', 'CHURN_RISK')),
  nivel_severidad text NOT NULL DEFAULT 'INFO' CHECK (nivel_severidad IN ('INFO', 'WARNING', 'CRITICAL')),
  origen text NOT NULL DEFAULT 'TALLERTRACK_APP',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  resuelto boolean NOT NULL DEFAULT false,
  resuelto_at timestamptz NULL,
  resuelto_por uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  n1d_dispatched boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hq_telemetry_events_created_at
  ON public.hq_telemetry_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hq_telemetry_events_unresolved
  ON public.hq_telemetry_events (resuelto, nivel_severidad, created_at DESC)
  WHERE resuelto = false;

CREATE INDEX IF NOT EXISTS idx_hq_telemetry_events_empresa_id
  ON public.hq_telemetry_events (empresa_id)
  WHERE empresa_id IS NOT NULL;

ALTER TABLE public.hq_telemetry_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hq_telemetry_superadmin_select" ON public.hq_telemetry_events;
CREATE POLICY "hq_telemetry_superadmin_select"
  ON public.hq_telemetry_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.perfiles p
      WHERE p.id = (SELECT auth.uid())
        AND UPPER(p.rol) = 'SUPERADMIN'
    )
  );

DROP POLICY IF EXISTS "hq_telemetry_superadmin_update" ON public.hq_telemetry_events;
CREATE POLICY "hq_telemetry_superadmin_update"
  ON public.hq_telemetry_events
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.perfiles p
      WHERE p.id = (SELECT auth.uid())
        AND UPPER(p.rol) = 'SUPERADMIN'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.perfiles p
      WHERE p.id = (SELECT auth.uid())
        AND UPPER(p.rol) = 'SUPERADMIN'
    )
  );

DROP POLICY IF EXISTS "hq_telemetry_authenticated_insert" ON public.hq_telemetry_events;
CREATE POLICY "hq_telemetry_authenticated_insert"
  ON public.hq_telemetry_events
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "hq_telemetry_anon_error_insert" ON public.hq_telemetry_events;
CREATE POLICY "hq_telemetry_anon_error_insert"
  ON public.hq_telemetry_events
  FOR INSERT
  TO anon
  WITH CHECK (tipo_evento IN ('ERROR_P1', 'SENTRY_ERROR'));
