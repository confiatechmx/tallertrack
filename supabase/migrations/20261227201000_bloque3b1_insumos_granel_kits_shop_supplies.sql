-- Etapa 3B.1 - Inventario de Refacciones e Insumos a Granel, Vales con PIN, Shop Supplies y Kits de Servicio (Canned Jobs)
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

-- 1. Inventario de refacciones propias e insumos fraccionables (ej. Tambo 200L de aceite vendido por litro)
CREATE TABLE IF NOT EXISTS public.inventario_insumos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  sucursal_id uuid REFERENCES public.sucursales(id) ON DELETE SET NULL,
  sku text,
  nombre text NOT NULL,
  categoria text NOT NULL DEFAULT 'REFACCION'
    CHECK (categoria IN ('ACEITE_GRANEL', 'FILTRO', 'REFACCION', 'CONSUMIBLE', 'QUIMICO')),
  unidad_medida text NOT NULL DEFAULT 'PZA'
    CHECK (unidad_medida IN ('L', 'ML', 'PZA', 'KG', 'JGO')),
  contenido_envase numeric(12, 3) NOT NULL DEFAULT 1 CHECK (contenido_envase > 0),
  stock_actual numeric(12, 3) NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
  stock_minimo numeric(12, 3) NOT NULL DEFAULT 2 CHECK (stock_minimo >= 0),
  costo_unitario numeric(12, 2) NOT NULL DEFAULT 0 CHECK (costo_unitario >= 0),
  precio_venta numeric(12, 2) NOT NULL DEFAULT 0 CHECK (precio_venta >= 0),
  ubicacion text,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventario_insumos_empresa
  ON public.inventario_insumos (empresa_id, activo);

ALTER TABLE public.inventario_insumos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inventario_insumos_tenant_select" ON public.inventario_insumos;
CREATE POLICY "inventario_insumos_tenant_select"
  ON public.inventario_insumos
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "inventario_insumos_tenant_write" ON public.inventario_insumos;
CREATE POLICY "inventario_insumos_tenant_write"
  ON public.inventario_insumos
  FOR ALL
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

-- 2. Vales de salida de almacén con validación PIN
CREATE TABLE IF NOT EXISTS public.vales_almacen_insumos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  sucursal_id uuid REFERENCES public.sucursales(id) ON DELETE SET NULL,
  insumo_id uuid NOT NULL REFERENCES public.inventario_insumos(id) ON DELETE RESTRICT,
  orden_servicio_id uuid REFERENCES public.ordenes_servicio(id) ON DELETE SET NULL,
  mecanico_id uuid REFERENCES public.empleados(id) ON DELETE SET NULL,
  cantidad numeric(12, 3) NOT NULL CHECK (cantidad > 0),
  costo_total numeric(12, 2) NOT NULL DEFAULT 0,
  pin_verificado boolean NOT NULL DEFAULT false,
  notas text,
  created_by uuid REFERENCES public.perfiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vales_almacen_empresa_created
  ON public.vales_almacen_insumos (empresa_id, created_at DESC);

ALTER TABLE public.vales_almacen_insumos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vales_almacen_tenant_select" ON public.vales_almacen_insumos;
CREATE POLICY "vales_almacen_tenant_select"
  ON public.vales_almacen_insumos
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "vales_almacen_tenant_insert" ON public.vales_almacen_insumos;
CREATE POLICY "vales_almacen_tenant_insert"
  ON public.vales_almacen_insumos
  FOR INSERT
  TO authenticated
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

-- 3. Kits de Servicio (Canned Jobs) y sus partidas compuestas
CREATE TABLE IF NOT EXISTS public.kits_servicio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  descripcion text,
  categoria text NOT NULL DEFAULT 'Mantenimiento',
  precio_paquete_sugerido numeric(12, 2),
  tiempo_estimado_horas numeric(6, 2) NOT NULL DEFAULT 1,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kits_servicio_empresa
  ON public.kits_servicio (empresa_id, activo);

ALTER TABLE public.kits_servicio ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kits_servicio_tenant_select" ON public.kits_servicio;
CREATE POLICY "kits_servicio_tenant_select"
  ON public.kits_servicio
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "kits_servicio_admin_write" ON public.kits_servicio;
CREATE POLICY "kits_servicio_admin_write"
  ON public.kits_servicio
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

CREATE TABLE IF NOT EXISTS public.kit_servicio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  kit_id uuid NOT NULL REFERENCES public.kits_servicio(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('SERVICIO', 'INSUMO', 'REFACCION_LIBRE')),
  servicio_id uuid REFERENCES public.servicios_taller(id) ON DELETE SET NULL,
  insumo_id uuid REFERENCES public.inventario_insumos(id) ON DELETE SET NULL,
  descripcion text NOT NULL,
  cantidad numeric(12, 3) NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  precio_unitario numeric(12, 2) NOT NULL DEFAULT 0 CHECK (precio_unitario >= 0),
  costo_unitario numeric(12, 2) NOT NULL DEFAULT 0 CHECK (costo_unitario >= 0),
  orden integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_kit_servicio_items_kit
  ON public.kit_servicio_items (kit_id, orden);

ALTER TABLE public.kit_servicio_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kit_servicio_items_tenant_select" ON public.kit_servicio_items;
CREATE POLICY "kit_servicio_items_tenant_select"
  ON public.kit_servicio_items
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "kit_servicio_items_admin_write" ON public.kit_servicio_items;
CREATE POLICY "kit_servicio_items_admin_write"
  ON public.kit_servicio_items
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

-- 4. Configuración de Shop Supplies (Insumos de taller) en tenant_settings
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS shop_supplies_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shop_supplies_pct numeric(5, 2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS shop_supplies_max_mxn numeric(10, 2) NOT NULL DEFAULT 250.00,
  ADD COLUMN IF NOT EXISTS shop_supplies_label text NOT NULL DEFAULT 'Insumos de taller (Shop Supplies)';

-- 5. RPC atómica para despachar vale de almacén con descuento fraccionable seguro
CREATE OR REPLACE FUNCTION public.fn_despachar_vale_insumo(
  p_insumo_id uuid,
  p_cantidad numeric,
  p_orden_servicio_id uuid DEFAULT NULL,
  p_mecanico_id uuid DEFAULT NULL,
  p_pin_verificado boolean DEFAULT false,
  p_notas text DEFAULT NULL,
  p_agregar_a_orden boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_insumo public.inventario_insumos%ROWTYPE;
  v_user_empresa uuid;
  v_vale_id uuid;
  v_costo_total numeric(12, 2);
  v_subtotal_venta numeric(12, 2);
  v_nuevo_stock numeric(12, 3);
  v_emp_activo boolean;
  v_emp_estatus text;
  v_sub_estatus text;
BEGIN
  IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
    RAISE EXCEPTION 'La cantidad a despachar debe ser mayor a 0.';
  END IF;

  SELECT * INTO v_insumo
  FROM public.inventario_insumos
  WHERE id = p_insumo_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insumo no encontrado.';
  END IF;

  v_user_empresa := public.user_empresa_id();
  IF NOT public.is_superadmin() AND (v_user_empresa IS NULL OR v_user_empresa <> v_insumo.empresa_id) THEN
    RAISE EXCEPTION 'Acceso denegado a este insumo.';
  END IF;

  SELECT e.activo, upper(coalesce(e.estatus_operativo, '')), upper(coalesce(ts.estatus, ''))
  INTO v_emp_activo, v_emp_estatus, v_sub_estatus
  FROM public.empresas e
  LEFT JOIN public.tenant_subscriptions ts ON ts.empresa_id = e.id
  WHERE e.id = v_insumo.empresa_id;

  IF NOT public.is_superadmin() AND (v_emp_activo IS FALSE OR v_emp_estatus IN ('SUSPENDIDO', 'SOLO_LECTURA') OR v_sub_estatus IN ('SUSPENDIDO', 'SOLO_LECTURA', 'CANCELADA')) THEN
    RAISE EXCEPTION 'Cuenta en modo Solo Lectura o Suspendida: no se permiten salidas de almacén.';
  END IF;

  IF v_insumo.stock_actual < p_cantidad THEN
    RAISE EXCEPTION 'Stock insuficiente: disponible % %, solicitado % %.',
      v_insumo.stock_actual, v_insumo.unidad_medida, p_cantidad, v_insumo.unidad_medida;
  END IF;

  v_nuevo_stock := round((v_insumo.stock_actual - p_cantidad)::numeric, 3);
  v_costo_total := round((v_insumo.costo_unitario * p_cantidad)::numeric, 2);
  v_subtotal_venta := round((v_insumo.precio_venta * p_cantidad)::numeric, 2);

  UPDATE public.inventario_insumos
  SET stock_actual = v_nuevo_stock,
      updated_at = now()
  WHERE id = v_insumo.id;

  INSERT INTO public.vales_almacen_insumos (
    empresa_id,
    sucursal_id,
    insumo_id,
    orden_servicio_id,
    mecanico_id,
    cantidad,
    costo_total,
    pin_verificado,
    notas,
    created_by
  )
  VALUES (
    v_insumo.empresa_id,
    v_insumo.sucursal_id,
    v_insumo.id,
    p_orden_servicio_id,
    p_mecanico_id,
    p_cantidad,
    v_costo_total,
    COALESCE(p_pin_verificado, false),
    p_notas,
    (SELECT auth.uid())
  )
  RETURNING id INTO v_vale_id;

  IF p_agregar_a_orden IS TRUE AND p_orden_servicio_id IS NOT NULL THEN
    INSERT INTO public.orden_servicio_refacciones (
      empresa_id,
      orden_servicio_id,
      nombre,
      numero_parte,
      proveedor,
      cantidad,
      costo_unitario,
      precio_unitario,
      subtotal,
      estatus_aprobacion,
      paquete_operacion
    )
    VALUES (
      v_insumo.empresa_id,
      p_orden_servicio_id,
      v_insumo.nombre || ' (' || v_insumo.unidad_medida || ')',
      v_insumo.sku,
      'Almacén Interno',
      p_cantidad,
      v_insumo.costo_unitario,
      v_insumo.precio_venta,
      v_subtotal_venta,
      'Aprobado',
      'Insumos y Refacciones de Almacén'
    );
  END IF;

  RETURN jsonb_build_object(
    'vale_id', v_vale_id,
    'nuevo_stock', v_nuevo_stock,
    'costo_total', v_costo_total,
    'subtotal_venta', v_subtotal_venta
  );
END;
$$;
