-- Bloque 3B.6: Recordatorios Automáticos Preventivos Deterministas (Tiempo / Km / Diferidos / Citas 24h)
-- Multi-tenant RLS + Idempotencia estricta por (empresa_id, dedup_key) + Protección SOLO_LECTURA

CREATE TABLE IF NOT EXISTS public.recordatorios_reglas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  nombre text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('TIEMPO_SERVICIO', 'KM_ESTIMADO', 'TRABAJO_DIFERIDO', 'CITA_24H')),
  dias_intervalo integer NOT NULL DEFAULT 180 CHECK (dias_intervalo > 0),
  km_intervalo integer NULL CHECK (km_intervalo IS NULL OR km_intervalo > 0),
  palabras_clave text[] NOT NULL DEFAULT '{}'::text[],
  plantilla_mensaje text NOT NULL,
  waba_template_name text NULL,
  waba_template_lang text NOT NULL DEFAULT 'es_MX',
  activa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_recordatorios_reglas_empresa_codigo UNIQUE (empresa_id, codigo)
);

CREATE INDEX IF NOT EXISTS idx_recordatorios_reglas_empresa_activa
  ON public.recordatorios_reglas (empresa_id, activa);

CREATE TABLE IF NOT EXISTS public.recordatorios_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  regla_id uuid NULL REFERENCES public.recordatorios_reglas(id) ON DELETE SET NULL,
  regla_codigo text NOT NULL,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  vehiculo_id uuid NULL REFERENCES public.vehiculos(id) ON DELETE SET NULL,
  orden_origen_id uuid NULL REFERENCES public.ordenes_servicio(id) ON DELETE SET NULL,
  cita_id uuid NULL REFERENCES public.citas(id) ON DELETE SET NULL,
  trabajo_diferido_id uuid NULL REFERENCES public.trabajos_diferidos(id) ON DELETE SET NULL,
  dedup_key text NOT NULL,
  telefono text NOT NULL,
  mensaje text NOT NULL,
  canal text NOT NULL CHECK (canal IN ('META_WABA_CLOUD', 'WA_ME_MANUAL')),
  estatus text NOT NULL DEFAULT 'PENDIENTE' CHECK (estatus IN ('PENDIENTE', 'ENVIADO', 'FALLIDO', 'DESCARTADO')),
  external_message_id text NULL,
  error_detalle text NULL,
  enviado_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_recordatorios_log_empresa_dedup UNIQUE (empresa_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_recordatorios_log_empresa_estatus
  ON public.recordatorios_log (empresa_id, estatus, created_at DESC);

ALTER TABLE public.recordatorios_reglas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recordatorios_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "recordatorios_reglas_tenant_select" ON public.recordatorios_reglas;
CREATE POLICY "recordatorios_reglas_tenant_select"
  ON public.recordatorios_reglas
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "recordatorios_reglas_admin_write" ON public.recordatorios_reglas;
CREATE POLICY "recordatorios_reglas_admin_write"
  ON public.recordatorios_reglas
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

DROP POLICY IF EXISTS "recordatorios_log_tenant_select" ON public.recordatorios_log;
CREATE POLICY "recordatorios_log_tenant_select"
  ON public.recordatorios_log
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "recordatorios_log_tenant_insert" ON public.recordatorios_log;
CREATE POLICY "recordatorios_log_tenant_insert"
  ON public.recordatorios_log
  FOR INSERT
  TO authenticated
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "recordatorios_log_tenant_update" ON public.recordatorios_log;
CREATE POLICY "recordatorios_log_tenant_update"
  ON public.recordatorios_log
  FOR UPDATE
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "recordatorios_log_admin_delete" ON public.recordatorios_log;
CREATE POLICY "recordatorios_log_admin_delete"
  ON public.recordatorios_log
  FOR DELETE
  TO authenticated
  USING (public.is_tenant_admin(empresa_id));

DROP TRIGGER IF EXISTS trg_enforce_readonly_recordatorios_reglas ON public.recordatorios_reglas;
CREATE TRIGGER trg_enforce_readonly_recordatorios_reglas
  BEFORE INSERT OR UPDATE OR DELETE ON public.recordatorios_reglas
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();

DROP TRIGGER IF EXISTS trg_enforce_readonly_recordatorios_log ON public.recordatorios_log;
CREATE TRIGGER trg_enforce_readonly_recordatorios_log
  BEFORE INSERT OR UPDATE OR DELETE ON public.recordatorios_log
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();
