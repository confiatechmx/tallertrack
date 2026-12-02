-- ==============================================================================
-- MIGRACIÓN: RPC Segura para Limpiar Datos Transaccionales de un Tenant desde HQ
-- Protegida estrictamente con is_superadmin()
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.fn_hq_limpiar_datos_tenant(p_empresa_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Solo SuperAdmin puede limpiar datos de un tenant';
  END IF;

  -- 1. Caja y arqueos
  DELETE FROM public.caja_arqueos_denominaciones
  WHERE turno_id IN (SELECT id FROM public.caja_turnos WHERE empresa_id = p_empresa_id);

  DELETE FROM public.caja_traspasos_fondos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.caja_movimientos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.caja_turnos WHERE empresa_id = p_empresa_id;

  -- 2. Pagos, compras, abonos y detalle de órdenes
  DELETE FROM public.proveedores_abonos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.pagos_orden WHERE empresa_id = p_empresa_id;
  DELETE FROM public.orden_servicio_refacciones
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.orden_servicio_servicios
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.inspecciones_dvi
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.trabajos_diferidos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.compras_proveedores WHERE empresa_id = p_empresa_id;

  -- 3. Órdenes, cotizaciones, vehículos y clientes
  DELETE FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id;
  DELETE FROM public.cotizaciones WHERE empresa_id = p_empresa_id;
  DELETE FROM public.vehiculos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.clientes WHERE empresa_id = p_empresa_id;

  -- 4. Resetear saldos de fondos de caja del tenant
  UPDATE public.caja_fondos SET saldo_actual = 0 WHERE empresa_id = p_empresa_id;

  RETURN jsonb_build_object(
    'success', true,
    'empresa_id', p_empresa_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_hq_limpiar_datos_tenant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_hq_limpiar_datos_tenant(uuid) TO authenticated;
