-- Etapa 3B.5 - Agenda de Citas y Planeación de Bahías/Rampas + Recordatorio WhatsApp 24h
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

ALTER TABLE public.citas
  ADD COLUMN IF NOT EXISTS empresa_id uuid REFERENCES public.empresas(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sucursal_id uuid REFERENCES public.sucursales(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vehiculo_id uuid REFERENCES public.vehiculos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mecanico_id uuid REFERENCES public.empleados(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bahia_rampa text,
  ADD COLUMN IF NOT EXISTS duracion_minutos integer NOT NULL DEFAULT 60 CHECK (duracion_minutos >= 15 AND duracion_minutos <= 480),
  ADD COLUMN IF NOT EXISTS kit_servicio_id uuid REFERENCES public.kits_servicio(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS orden_servicio_id uuid REFERENCES public.ordenes_servicio(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recordatorio_24h_enviado_at timestamptz,
  ADD COLUMN IF NOT EXISTS notas text;

-- Backfill empresa_id desde clientes para citas históricas si existen
UPDATE public.citas c
SET empresa_id = cl.empresa_id
FROM public.clientes cl
WHERE c.cliente_id = cl.id AND c.empresa_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_citas_empresa_fecha
  ON public.citas (empresa_id, fecha_cita);

ALTER TABLE public.citas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "citas_tenant_all" ON public.citas;
CREATE POLICY "citas_tenant_all"
  ON public.citas
  FOR ALL
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP TRIGGER IF EXISTS trg_enforce_readonly_citas ON public.citas;
CREATE TRIGGER trg_enforce_readonly_citas
  BEFORE INSERT OR UPDATE OR DELETE ON public.citas
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_assert_tenant_writable();
