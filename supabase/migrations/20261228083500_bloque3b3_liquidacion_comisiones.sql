-- Etapa 3B.3 - Liquidación Semanal de Comisiones y Destajo (Mecánicos y Asesores) con Ajuste por Garantías
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

CREATE TABLE IF NOT EXISTS public.liquidaciones_comisiones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  sucursal_id uuid REFERENCES public.sucursales(id) ON DELETE SET NULL,
  empleado_id uuid NOT NULL REFERENCES public.empleados(id) ON DELETE RESTRICT,
  empleado_nombre text NOT NULL,
  periodo_inicio date NOT NULL,
  periodo_fin date NOT NULL,
  total_mano_obra numeric(12, 2) NOT NULL DEFAULT 0,
  total_comision_bruta numeric(12, 2) NOT NULL DEFAULT 0,
  total_descuentos_garantia numeric(12, 2) NOT NULL DEFAULT 0,
  total_bonos_extra numeric(12, 2) NOT NULL DEFAULT 0,
  total_neto_pagar numeric(12, 2) NOT NULL DEFAULT 0,
  metodo_pago text NOT NULL DEFAULT 'EFECTIVO_CAJA'
    CHECK (metodo_pago IN ('EFECTIVO_CAJA', 'TRANSFERENCIA', 'OTRO')),
  caja_movimiento_id uuid REFERENCES public.caja_movimientos(id) ON DELETE SET NULL,
  estatus text NOT NULL DEFAULT 'PAGADA'
    CHECK (estatus IN ('PAGADA', 'CANCELADA')),
  notas text,
  created_by uuid REFERENCES public.perfiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_liquidaciones_comisiones_empresa_fecha
  ON public.liquidaciones_comisiones (empresa_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.liquidacion_comision_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  liquidacion_id uuid NOT NULL REFERENCES public.liquidaciones_comisiones(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('SERVICIO', 'DESCUENTO_GARANTIA', 'BONO')),
  orden_servicio_id uuid REFERENCES public.ordenes_servicio(id) ON DELETE SET NULL,
  orden_servicio_servicio_id uuid REFERENCES public.orden_servicio_servicios(id) ON DELETE SET NULL,
  descripcion text NOT NULL,
  monto_base numeric(12, 2) NOT NULL DEFAULT 0,
  porcentaje numeric(6, 2) NOT NULL DEFAULT 0,
  monto_comision numeric(12, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Índices UNIQUE parciales: impiden pagar 2 veces el mismo servicio o descontar 2 veces la misma garantía
CREATE UNIQUE INDEX IF NOT EXISTS idx_liq_items_servicio_unique
  ON public.liquidacion_comision_items (orden_servicio_servicio_id)
  WHERE orden_servicio_servicio_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_liq_items_garantia_unique
  ON public.liquidacion_comision_items (orden_servicio_id)
  WHERE tipo = 'DESCUENTO_GARANTIA' AND orden_servicio_id IS NOT NULL;

ALTER TABLE public.liquidaciones_comisiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liquidacion_comision_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "liquidaciones_comisiones_tenant_select" ON public.liquidaciones_comisiones;
CREATE POLICY "liquidaciones_comisiones_tenant_select"
  ON public.liquidaciones_comisiones
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "liquidaciones_comisiones_admin_write" ON public.liquidaciones_comisiones;
CREATE POLICY "liquidaciones_comisiones_admin_write"
  ON public.liquidaciones_comisiones
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

DROP POLICY IF EXISTS "liquidacion_comision_items_tenant_select" ON public.liquidacion_comision_items;
CREATE POLICY "liquidacion_comision_items_tenant_select"
  ON public.liquidacion_comision_items
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "liquidacion_comision_items_admin_write" ON public.liquidacion_comision_items;
CREATE POLICY "liquidacion_comision_items_admin_write"
  ON public.liquidacion_comision_items
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

DROP TRIGGER IF EXISTS trg_enforce_readonly_liquidaciones ON public.liquidaciones_comisiones;
CREATE TRIGGER trg_enforce_readonly_liquidaciones
  BEFORE INSERT OR UPDATE OR DELETE ON public.liquidaciones_comisiones
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_assert_tenant_writable();
