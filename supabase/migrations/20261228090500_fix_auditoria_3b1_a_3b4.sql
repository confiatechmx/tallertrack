-- Fix Auditoria Bloques 3B.1 - 3B.4 - TallerTrack (vsgjdnwdgyirgasrwvpq)
-- 1. Corregir fn_despachar_vale_insumo (eliminar columna inexistente empresas.estatus_operativo + cerrar IDOR en orden/mecanico)
-- 2. Agregar triggers SOLO_LECTURA (fn_assert_tenant_writable) en las 4 tablas de Bloque 3B.1
-- 3. Proteger columnas de crédito en public.clientes para que solo is_tenant_admin pueda modificarlas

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
  v_meta_estatus text;
  v_sub_estatus text;
  v_ord_empresa uuid;
  v_mec_empresa uuid;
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

  SELECT
    e.activo,
    upper(coalesce(e.custom_metadata->'suscripcion'->>'estatus', '')),
    upper(coalesce(ts.estatus, ''))
  INTO v_emp_activo, v_meta_estatus, v_sub_estatus
  FROM public.empresas e
  LEFT JOIN public.tenant_subscriptions ts ON ts.empresa_id = e.id
  WHERE e.id = v_insumo.empresa_id;

  IF NOT public.is_superadmin() AND (
    v_emp_activo IS FALSE
    OR v_meta_estatus IN ('SUSPENDIDO', 'SOLO_LECTURA', 'CANCELADO', 'CANCELADA')
    OR v_sub_estatus IN ('SUSPENDIDO', 'SOLO_LECTURA', 'CANCELADO', 'CANCELADA')
  ) THEN
    RAISE EXCEPTION 'Cuenta en modo Solo Lectura o Suspendida: no se permiten salidas de almacén.';
  END IF;

  -- Validación anti-IDOR: orden_servicio y mecánico deben pertenecer al mismo tenant
  IF p_orden_servicio_id IS NOT NULL THEN
    SELECT empresa_id INTO v_ord_empresa
    FROM public.ordenes_servicio
    WHERE id = p_orden_servicio_id;
    IF v_ord_empresa IS NULL OR v_ord_empresa <> v_insumo.empresa_id THEN
      RAISE EXCEPTION 'La orden de servicio no pertenece a esta empresa.';
    END IF;
  END IF;

  IF p_mecanico_id IS NOT NULL THEN
    SELECT empresa_id INTO v_mec_empresa
    FROM public.empleados
    WHERE id = p_mecanico_id;
    IF v_mec_empresa IS NULL OR v_mec_empresa <> v_insumo.empresa_id THEN
      RAISE EXCEPTION 'El mecánico seleccionado no pertenece a esta empresa.';
    END IF;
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
    empresa_id, sucursal_id, insumo_id, orden_servicio_id, mecanico_id,
    cantidad, costo_total, pin_verificado, notas, created_by
  )
  VALUES (
    v_insumo.empresa_id, v_insumo.sucursal_id, v_insumo.id, p_orden_servicio_id, p_mecanico_id,
    p_cantidad, v_costo_total, COALESCE(p_pin_verificado, false), p_notas, (SELECT auth.uid())
  )
  RETURNING id INTO v_vale_id;

  IF p_agregar_a_orden IS TRUE AND p_orden_servicio_id IS NOT NULL THEN
    INSERT INTO public.orden_servicio_refacciones (
      empresa_id, orden_servicio_id, nombre, numero_parte, proveedor, cantidad,
      costo_unitario, precio_unitario, subtotal, estatus_aprobacion, paquete_operacion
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

-- 2. Triggers SOLO_LECTURA en tablas 3B.1
DROP TRIGGER IF EXISTS trg_enforce_readonly_inventario_insumos ON public.inventario_insumos;
CREATE TRIGGER trg_enforce_readonly_inventario_insumos
  BEFORE INSERT OR UPDATE OR DELETE ON public.inventario_insumos
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();

DROP TRIGGER IF EXISTS trg_enforce_readonly_vales_almacen ON public.vales_almacen_insumos;
CREATE TRIGGER trg_enforce_readonly_vales_almacen
  BEFORE INSERT OR UPDATE OR DELETE ON public.vales_almacen_insumos
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();

DROP TRIGGER IF EXISTS trg_enforce_readonly_kits_servicio ON public.kits_servicio;
CREATE TRIGGER trg_enforce_readonly_kits_servicio
  BEFORE INSERT OR UPDATE OR DELETE ON public.kits_servicio
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();

DROP TRIGGER IF EXISTS trg_enforce_readonly_kit_items ON public.kit_servicio_items;
CREATE TRIGGER trg_enforce_readonly_kit_items
  BEFORE INSERT OR UPDATE OR DELETE ON public.kit_servicio_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();

-- 3. Proteger columnas de crédito en public.clientes (solo is_tenant_admin puede cambiarlas)
CREATE OR REPLACE FUNCTION public.fn_guard_clientes_credit_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.credito_habilitado IS DISTINCT FROM OLD.credito_habilitado
     OR NEW.limite_credito IS DISTINCT FROM OLD.limite_credito
     OR NEW.dias_credito IS DISTINCT FROM OLD.dias_credito THEN
    IF NOT public.is_tenant_admin(NEW.empresa_id) THEN
      RAISE EXCEPTION 'Solo un administrador o dueño puede modificar la línea de crédito del cliente.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_clientes_credit_admin ON public.clientes;
CREATE TRIGGER trg_guard_clientes_credit_admin
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_clientes_credit_admin();
