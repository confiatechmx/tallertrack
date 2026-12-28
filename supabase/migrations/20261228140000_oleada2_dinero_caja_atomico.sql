-- ============================================================================
-- OLEADA 2 — INTEGRIDAD FINANCIERA, RPCs ATÓMICAS Y CONCURRENCIA
-- ============================================================================

-- 1. ÍNDICE ÚNICO PARCIAL: IMPEDIR 2 TURNOS 'ABIERTO' SIMULTÁNEOS POR SUCURSAL
CREATE UNIQUE INDEX IF NOT EXISTS uq_caja_turnos_abierto_sucursal
  ON public.caja_turnos (sucursal_id)
  WHERE estado = 'ABIERTO';

-- 2. IDEMPOTENCIA EN pagos_orden CONTRA DOBLE COBRO / REPLAY OFFLINE
ALTER TABLE public.pagos_orden
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_orden_empresa_idempotency
  ON public.pagos_orden (empresa_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_orden_empresa_external_tx
  ON public.pagos_orden (empresa_id, external_transaction_id)
  WHERE external_transaction_id IS NOT NULL AND deleted_at IS NULL;

-- 3. ELIMINAR SOBRECARGAS DUPLICADAS DE fn_registrar_venta_multi_pago (PGRST203)
DROP FUNCTION IF EXISTS public.fn_registrar_venta_multi_pago(uuid, uuid, uuid, jsonb, jsonb, uuid, jsonb);
DROP FUNCTION IF EXISTS public.fn_registrar_venta_multi_pago(uuid, uuid, uuid, uuid, jsonb, jsonb, jsonb);

CREATE OR REPLACE FUNCTION public.fn_registrar_venta_multi_pago(
  p_cliente_id uuid,
  p_vehiculo_id uuid,
  p_vendedor_id uuid,
  p_sucursal_id uuid DEFAULT NULL::uuid,
  p_items jsonb DEFAULT '[]'::jsonb,
  p_pagos jsonb DEFAULT '[]'::jsonb,
  p_servicios_adicionales jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id UUID;
  v_sucursal_id UUID := p_sucursal_id;
  v_vendedor_id UUID := p_vendedor_id;
  v_cot_id UUID;
  v_orden_id UUID;
  v_active_turno_id UUID;
  v_fondo_operativo_id UUID;
  v_total_venta NUMERIC := 0;
  v_total_pagado NUMERIC := 0;
  v_item RECORD;
  v_srv RECORD;
  v_pago RECORD;
  v_stock_res JSONB;
  v_prov TEXT;
  v_caja_fondo_id UUID;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    SELECT empresa_id INTO v_empresa_id FROM public.clientes WHERE id = p_cliente_id;
  ELSE
    v_empresa_id := public.user_empresa_id();
    IF v_empresa_id IS NULL AND public.is_superadmin() THEN
      SELECT empresa_id INTO v_empresa_id FROM public.clientes WHERE id = p_cliente_id;
    END IF;
  END IF;

  IF v_empresa_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Empresa no resuelta');
  END IF;

  IF v_sucursal_id IS NULL THEN
    SELECT id INTO v_sucursal_id FROM public.sucursales WHERE empresa_id = v_empresa_id ORDER BY es_matriz DESC LIMIT 1;
  END IF;

  IF v_vendedor_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.perfiles WHERE id = v_vendedor_id) THEN
    v_vendedor_id := CASE WHEN auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid()) THEN auth.uid() ELSE NULL END;
  END IF;

  -- Validar y descontar stock de llantas atómicamente (sin overselling)
  IF p_items IS NOT NULL AND jsonb_array_length(p_items) > 0 THEN
    v_stock_res := public.fn_descontar_stock_orden(p_items);
    IF COALESCE((v_stock_res->>'success')::boolean, false) = false THEN
      RETURN v_stock_res;
    END IF;
  END IF;

  -- Calcular total de items + servicios
  SELECT COALESCE(SUM(COALESCE((elem->>'subtotal')::NUMERIC, (elem->>'cantidad')::NUMERIC * (elem->>'precio_unitario')::NUMERIC)), 0)
  INTO v_total_venta
  FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) AS elem;

  v_total_venta := v_total_venta + COALESCE((
    SELECT SUM(COALESCE((elem->>'precio_cobrado')::NUMERIC, (elem->>'precio')::NUMERIC, 0) * GREATEST(1, COALESCE((elem->>'cantidad')::NUMERIC, 1)))
    FROM jsonb_array_elements(COALESCE(p_servicios_adicionales, '[]'::jsonb)) AS elem
  ), 0);

  INSERT INTO public.cotizaciones (empresa_id, sucursal_id, cliente_id, vehiculo_id, vendedor_id, estatus, total)
  VALUES (v_empresa_id, v_sucursal_id, p_cliente_id, p_vehiculo_id, v_vendedor_id, 'Aprobada', v_total_venta)
  RETURNING id INTO v_cot_id;

  FOR v_item IN
    SELECT
      (elem->>'llanta_id')::UUID AS llanta_id,
      COALESCE((elem->>'cantidad')::INTEGER, 1) AS cantidad,
      COALESCE((elem->>'precio_unitario')::NUMERIC, 0) AS precio_unitario,
      COALESCE((elem->>'subtotal')::NUMERIC, COALESCE((elem->>'cantidad')::NUMERIC, 1) * COALESCE((elem->>'precio_unitario')::NUMERIC, 0)) AS subtotal
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) AS elem
  LOOP
    INSERT INTO public.detalles_cotizacion (cotizacion_id, llanta_id, cantidad, precio_unitario, subtotal, estatus_aprobacion)
    VALUES (v_cot_id, v_item.llanta_id, v_item.cantidad, v_item.precio_unitario, v_item.subtotal, 'Aprobado');
  END LOOP;

  INSERT INTO public.ordenes_servicio (
    empresa_id, sucursal_id, cliente_id, vehiculo_id, cotizacion_id,
    estado, sub_estado, estatus_pago, nivel_gasolina, notas_recepcion
  ) VALUES (
    v_empresa_id, v_sucursal_id, p_cliente_id, p_vehiculo_id, v_cot_id,
    'Entregado', 'Venta Mostrador', 'Pendiente', 'No Aplica', 'Venta directa POS'
  ) RETURNING id INTO v_orden_id;

  FOR v_srv IN
    SELECT
      NULLIF(elem->>'servicio_id', '')::UUID AS servicio_id,
      COALESCE(elem->>'concepto_personalizado', elem->>'nombre', 'Servicio Mostrador') AS concepto,
      COALESCE((elem->>'precio_cobrado')::NUMERIC, (elem->>'precio')::NUMERIC, 0) AS precio,
      GREATEST(1, COALESCE((elem->>'cantidad')::INTEGER, 1)) AS cantidad
    FROM jsonb_array_elements(COALESCE(p_servicios_adicionales, '[]'::jsonb)) AS elem
  LOOP
    INSERT INTO public.orden_servicio_servicios (
      orden_servicio_id, servicio_id, concepto_personalizado, precio_cobrado, cantidad, estatus_aprobacion
    ) VALUES (
      v_orden_id, v_srv.servicio_id, v_srv.concepto, v_srv.precio, v_srv.cantidad, 'Aprobado'
    );
  END LOOP;

  SELECT id INTO v_active_turno_id
  FROM public.caja_turnos
  WHERE sucursal_id = v_sucursal_id AND empresa_id = v_empresa_id AND estado = 'ABIERTO'
  LIMIT 1;

  SELECT id INTO v_fondo_operativo_id
  FROM public.caja_fondos
  WHERE sucursal_id = v_sucursal_id AND empresa_id = v_empresa_id AND tipo IN ('OPERATIVO', 'MOSTRADOR')
  ORDER BY tipo = 'OPERATIVO' DESC
  LIMIT 1;

  FOR v_pago IN
    SELECT
      COALESCE(NULLIF(elem->>'metodo', ''), NULLIF(elem->>'proveedor_pago', ''), 'Efectivo') AS metodo,
      COALESCE((elem->>'monto_total')::NUMERIC, (elem->>'monto')::NUMERIC, 0) AS monto,
      NULLIF(BTRIM(elem->>'referencia'), '') AS referencia,
      COALESCE(NULLIF(BTRIM(elem->>'metodo_detalle'), ''), NULLIF(BTRIM(elem->>'detalle'), '')) AS detalle,
      NULLIF(elem->>'cuenta_bancaria_id', '')::UUID AS cuenta_bancaria_id,
      COALESCE((elem->>'comision_monto')::NUMERIC, 0) AS comision_monto,
      (elem->>'monto_neto')::NUMERIC AS monto_neto,
      COALESCE((elem->>'plazo_msi')::INTEGER, 0) AS plazo_msi,
      NULLIF(elem->>'tenant_metodo_pago_id', '')::UUID AS tenant_metodo_pago_id
    FROM jsonb_array_elements(COALESCE(p_pagos, '[]'::jsonb)) AS elem
  LOOP
    IF v_pago.monto <= 0 THEN CONTINUE; END IF;
    v_prov := CASE
      WHEN v_pago.metodo IN ('Tarjeta', 'Terminal', 'Clip', 'Point') THEN 'Tarjeta'
      WHEN v_pago.metodo IN ('Transferencia', 'SPEI') THEN 'Transferencia'
      WHEN v_pago.metodo IN ('KueskiPay', 'Kueski') THEN 'KueskiPay'
      WHEN v_pago.metodo = 'Atrato' THEN 'Atrato'
      WHEN v_pago.metodo = 'Stripe' THEN 'Stripe'
      WHEN v_pago.metodo IN ('Mercado Pago', 'MSI') THEN 'Mercado Pago'
      ELSE 'Efectivo'
    END;
    v_caja_fondo_id := CASE WHEN v_prov = 'Efectivo' THEN v_fondo_operativo_id ELSE NULL END;

    INSERT INTO public.pagos_orden (
      orden_servicio_id, empresa_id, sucursal_id, monto_total, proveedor_pago,
      metodo_detalle, referencia, estatus, fecha_pago, caja_turno_id,
      cuenta_bancaria_id, caja_fondo_id, comision_monto, monto_neto, plazo_msi, tenant_metodo_pago_id
    ) VALUES (
      v_orden_id, v_empresa_id, v_sucursal_id, v_pago.monto, v_prov,
      COALESCE(v_pago.detalle, v_pago.metodo || ' en Caja'),
      COALESCE(v_pago.referencia, 'VTA-' || UPPER(SUBSTRING(v_orden_id::text, 1, 8))),
      'Aprobado', timezone('utc'::text, now()), v_active_turno_id,
      v_pago.cuenta_bancaria_id, v_caja_fondo_id, v_pago.comision_monto,
      COALESCE(v_pago.monto_neto, v_pago.monto - v_pago.comision_monto),
      v_pago.plazo_msi, v_pago.tenant_metodo_pago_id
    );

    IF v_prov = 'Efectivo' AND v_caja_fondo_id IS NOT NULL THEN
      UPDATE public.caja_fondos
      SET saldo_actual = saldo_actual + v_pago.monto, updated_at = now()
      WHERE id = v_caja_fondo_id AND empresa_id = v_empresa_id;
    END IF;
    v_total_pagado := v_total_pagado + v_pago.monto;
  END LOOP;

  UPDATE public.ordenes_servicio
  SET estatus_pago = CASE
    WHEN v_total_venta > 0 AND v_total_pagado >= (v_total_venta - 0.5) THEN 'Pagado'
    WHEN v_total_pagado > 0 THEN 'Parcial'
    ELSE 'Pendiente'
  END
  WHERE id = v_orden_id;

  RETURN jsonb_build_object(
    'success', true,
    'cotizacion_id', v_cot_id,
    'orden_id', v_orden_id,
    'total_venta', v_total_venta,
    'total_pagado', v_total_pagado
  );
END;
$$;

-- 4. RPC ATÓMICO DE ANULACIÓN DE PAGO (REVIERTE caja_fondos Y RECALCULA estatus_pago CON FOR UPDATE)
CREATE OR REPLACE FUNCTION public.fn_anular_pago_orden(
  p_pago_id uuid,
  p_motivo text DEFAULT 'Anulado por usuario'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pago RECORD;
  v_cot_id UUID;
  v_descuento_efectivo NUMERIC := 0;
  v_nuevo_pagado NUMERIC := 0;
  v_serv_total NUMERIC := 0;
  v_ref_total NUMERIC := 0;
  v_cot_total NUMERIC := 0;
  v_total_orden NUMERIC := 0;
  v_nuevo_estatus TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  SELECT * INTO v_pago FROM public.pagos_orden WHERE id = p_pago_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Pago no encontrado');
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_pago.empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sin permisos para anular este pago');
  END IF;

  IF v_pago.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_deleted', true);
  END IF;

  SELECT cotizacion_id, COALESCE(descuento_efectivo_monto, 0)
  INTO v_cot_id, v_descuento_efectivo
  FROM public.ordenes_servicio
  WHERE id = v_pago.orden_servicio_id
  FOR UPDATE;

  UPDATE public.pagos_orden
  SET deleted_at = timezone('utc'::text, now()),
      estatus = 'Cancelado',
      notas = COALESCE(notas || ' | ', '') || 'Anulado: ' || COALESCE(NULLIF(TRIM(p_motivo), ''), 'Sin motivo')
  WHERE id = p_pago_id;

  IF v_pago.proveedor_pago = 'Efectivo' AND v_pago.caja_fondo_id IS NOT NULL THEN
    UPDATE public.caja_fondos
    SET saldo_actual = saldo_actual - v_pago.monto_total, updated_at = now()
    WHERE id = v_pago.caja_fondo_id AND empresa_id = v_pago.empresa_id;
  END IF;

  SELECT COALESCE(SUM(monto_total), 0) INTO v_nuevo_pagado
  FROM public.pagos_orden
  WHERE orden_servicio_id = v_pago.orden_servicio_id
    AND estatus IN ('Aprobado', 'COMPLETADO')
    AND deleted_at IS NULL;

  SELECT COALESCE(SUM(precio_cobrado * GREATEST(1, COALESCE(cantidad, 1))), 0) INTO v_serv_total
  FROM public.orden_servicio_servicios
  WHERE orden_servicio_id = v_pago.orden_servicio_id
    AND COALESCE(es_cortesia, false) = false
    AND (estatus_aprobacion IS NULL OR estatus_aprobacion NOT IN ('Diferido', 'Rechazado'));

  SELECT COALESCE(SUM(COALESCE(subtotal, cantidad * precio_unitario)), 0) INTO v_ref_total
  FROM public.orden_servicio_refacciones
  WHERE orden_servicio_id = v_pago.orden_servicio_id
    AND COALESCE(es_cortesia, false) = false
    AND (estatus_aprobacion IS NULL OR estatus_aprobacion NOT IN ('Diferido', 'Rechazado'));

  IF v_cot_id IS NOT NULL THEN
    SELECT COALESCE(SUM(subtotal), 0) INTO v_cot_total
    FROM public.detalles_cotizacion
    WHERE cotizacion_id = v_cot_id
      AND COALESCE(es_cortesia, false) = false
      AND (estatus_aprobacion IS NULL OR estatus_aprobacion NOT IN ('Diferido', 'Rechazado'));
  END IF;

  v_total_orden := GREATEST(0, (v_serv_total + v_ref_total + v_cot_total) - v_descuento_efectivo);

  IF v_total_orden > 0 AND v_nuevo_pagado >= (v_total_orden - 0.5) THEN
    v_nuevo_estatus := 'Pagado';
  ELSIF v_nuevo_pagado > 0 THEN
    v_nuevo_estatus := 'Parcial';
  ELSE
    v_nuevo_estatus := 'Pendiente';
  END IF;

  UPDATE public.ordenes_servicio
  SET estatus_pago = v_nuevo_estatus, updated_at = timezone('utc'::text, now())
  WHERE id = v_pago.orden_servicio_id;

  RETURN jsonb_build_object(
    'success', true,
    'orden_id', v_pago.orden_servicio_id,
    'nuevo_pagado', v_nuevo_pagado,
    'estatus_pago', v_nuevo_estatus
  );
END;
$$;

-- 5. RPC ATÓMICO DE REABASTECIMIENTO DE INSUMO A GRANEL (SIN LOST UPDATE)
CREATE OR REPLACE FUNCTION public.fn_reabastecer_insumo(
  p_insumo_id uuid,
  p_cantidad numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_insumo RECORD;
  v_nuevo_stock NUMERIC;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_QTY', 'message', 'La cantidad debe ser mayor a 0');
  END IF;

  SELECT * INTO v_insumo FROM public.inventario_insumos WHERE id = p_insumo_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Insumo no encontrado');
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_insumo.empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sin permisos para este insumo');
  END IF;

  v_nuevo_stock := ROUND((COALESCE(v_insumo.stock_actual, 0) + p_cantidad)::numeric, 3);

  UPDATE public.inventario_insumos
  SET stock_actual = v_nuevo_stock, updated_at = now()
  WHERE id = p_insumo_id;

  RETURN jsonb_build_object('success', true, 'insumo_id', p_insumo_id, 'nuevo_stock', v_nuevo_stock);
END;
$$;

-- 6. AMPLIAR CHECK CONSTRAINT DE hq_telemetry_events.tipo_evento PARA ALERTAS BILLING
ALTER TABLE public.hq_telemetry_events
  DROP CONSTRAINT IF EXISTS hq_telemetry_events_tipo_evento_check;

ALTER TABLE public.hq_telemetry_events
  ADD CONSTRAINT hq_telemetry_events_tipo_evento_check
  CHECK (tipo_evento IN (
    'POS_CUT_CLOSED',
    'ERROR_P1',
    'SENTRY_ERROR',
    'CHURN_RISK',
    'BILLING_PAYMENT_FAILED',
    'BILLING_DISPUTE_CREATED',
    'BILLING_CHARGE_REFUNDED',
    'FACTURAPI_USAGE_UPDATE'
  ));

-- 7. REVOCAR anon DE TODAS LAS RPCs NUEVAS/MODIFICADAS
REVOKE ALL ON FUNCTION public.fn_registrar_venta_multi_pago(uuid, uuid, uuid, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_venta_multi_pago(uuid, uuid, uuid, uuid, jsonb, jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_anular_pago_orden(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_anular_pago_orden(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_reabastecer_insumo(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reabastecer_insumo(uuid, numeric) TO authenticated, service_role;
