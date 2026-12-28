-- Etapa 3B.2 - Flujo Formal de Garantías y Retrabajos (Comebacks) + Control de Maquila Externa (Torno/Rectificadora)
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

-- 1. Columnas de Garantías / Comebacks en ordenes_servicio (preparadas para Liquidación de Comisiones 3B.3)
ALTER TABLE public.ordenes_servicio
  ADD COLUMN IF NOT EXISTS es_garantia boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS orden_origen_id uuid REFERENCES public.ordenes_servicio(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS causa_garantia text
    CHECK (causa_garantia IS NULL OR causa_garantia IN ('FALLA_PIEZA', 'ERROR_INSTALACION', 'NO_PROCEDE')),
  ADD COLUMN IF NOT EXISTS mecanico_responsable_garantia_id uuid REFERENCES public.empleados(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS notas_garantia text,
  ADD COLUMN IF NOT EXISTS descuento_comision_garantia_mxn numeric(12, 2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_ordenes_servicio_orden_origen_id
  ON public.ordenes_servicio (orden_origen_id)
  WHERE orden_origen_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ordenes_servicio_es_garantia
  ON public.ordenes_servicio (empresa_id, es_garantia)
  WHERE es_garantia = true;

-- 2. Tabla de Control de Maquila Externa (Torno, Rectificadora, Laboratorio Inyectores, etc.)
CREATE TABLE IF NOT EXISTS public.ordenes_maquila_externa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  sucursal_id uuid REFERENCES public.sucursales(id) ON DELETE SET NULL,
  orden_servicio_id uuid NOT NULL REFERENCES public.ordenes_servicio(id) ON DELETE CASCADE,
  proveedor_id uuid REFERENCES public.proveedores(id) ON DELETE SET NULL,
  taller_externo_nombre text NOT NULL,
  pieza_descripcion text NOT NULL,
  trabajo_solicitado text NOT NULL,
  estatus text NOT NULL DEFAULT 'ENVIADO'
    CHECK (estatus IN ('ENVIADO', 'EN_PROCESO', 'LISTO_RECOGER', 'RECIBIDO', 'CANCELADO')),
  costo_maquila numeric(12, 2) NOT NULL DEFAULT 0 CHECK (costo_maquila >= 0),
  precio_cliente numeric(12, 2) NOT NULL DEFAULT 0 CHECK (precio_cliente >= 0),
  cargado_a_orden boolean NOT NULL DEFAULT false,
  fecha_envio timestamptz NOT NULL DEFAULT now(),
  fecha_promesa timestamptz,
  fecha_recepcion timestamptz,
  notas text,
  created_by uuid REFERENCES public.perfiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ordenes_maquila_orden
  ON public.ordenes_maquila_externa (empresa_id, orden_servicio_id);

ALTER TABLE public.ordenes_maquila_externa ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ordenes_maquila_tenant_all" ON public.ordenes_maquila_externa;
CREATE POLICY "ordenes_maquila_tenant_all"
  ON public.ordenes_maquila_externa
  FOR ALL
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

-- 3. Candado SOLO_LECTURA / SUSPENDIDO en ordenes_maquila_externa
DROP TRIGGER IF EXISTS trg_enforce_readonly_maquila ON public.ordenes_maquila_externa;
CREATE TRIGGER trg_enforce_readonly_maquila
  BEFORE INSERT OR UPDATE OR DELETE ON public.ordenes_maquila_externa
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_assert_tenant_writable();
