-- ==============================================================================
-- Migration: 20261202130000_fix_fn_registrar_pagos_orden_multi_split.sql
-- Fix fn_registrar_pagos_orden_multi:
--   1. Accept both monto_total and monto from JSONB split payload
--   2. Map MSI -> 'Mercado Pago' properly in CASE
--   3. Skip rows with monto <= 0
--   4. Preserve metodo_detalle and referencia per split row
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.fn_registrar_pagos_orden_multi(
  p_orden_id UUID,
  p_pagos JSONB,
  p_sucursal_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id UUID;
  v_sucursal_id UUID;
  v_cot_id UUID;
  v_pago RECORD;
  v_prov TEXT;
  v_det TEXT;
  v_ref TEXT;
  v_cuenta_bancaria_id UUID;
  v_caja_fondo_id UUID;
  v_fondo_operativo_id UUID;
  v_active_turno_id UUID;
  v_nuevo_pagado NUMERIC := 0;
  v_total_orden NUMERIC := 0;
  v_serv_total NUMERIC := 0;
  v_ref_total NUMERIC := 0;
  v_cot_total NUMERIC := 0;
  v_nuevo_estatus TEXT;
  v_pagos_count INT := 0;
BEGIN
  SELECT empresa_id, sucursal_id, cotizacion_id
  INTO v_empresa_id, v_sucursal_id, v_cot_id
  FROM public.ordenes_servicio
  WHERE id = p_orden_id;

  IF v_empresa_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'ORDER_NOT_FOUND', 'message', 'Orden de servicio no encontrada');
  END IF;

  IF p_sucursal_id IS NOT NULL THEN
    v_sucursal_id := p_sucursal_id;
  END IF;

  IF p_pagos IS NULL OR jsonb_array_length(p_pagos) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'NO_PAYMENTS', 'message', 'Sin pagos para registrar');
  END IF;

  -- Detectar turno activo de la sucursal
  SELECT id INTO v_active_turno_id
  FROM public.caja_turnos
  WHERE sucursal_id = v_sucursal_id AND estado = 'ABIERTO'
  LIMIT 1;

  -- Detectar fondo operativo (Fondo 1) para cobros en efectivo
  SELECT id INTO v_fondo_operativo_id
  FROM public.caja_fondos
  WHERE sucursal_id = v_sucursal_id AND tipo IN ('MOSTRADOR', 'OPERATIVO')
  ORDER BY tipo = 'MOSTRADOR' DESC
  LIMIT 1;

  -- 1. Insertar cada pago en pagos_orden
  FOR v_pago IN
    SELECT
      COALESCE(NULLIF(elem->>'metodo', ''), NULLIF(elem->>'proveedor_pago', ''), 'Efectivo') AS metodo,
      NULLIF(elem->>'proveedor_pago', '') AS proveedor_pago,
      COALESCE((elem->>'monto_total')::NUMERIC, (elem->>'monto')::NUMERIC, 0) AS monto,
      NULLIF(BTRIM(elem->>'referencia'), '') AS referencia,
      COALESCE(NULLIF(BTRIM(elem->>'metodo_detalle'), ''), NULLIF(BTRIM(elem->>'detalle'), '')) AS detalle,
      elem->>'cuenta_bancaria_id' AS cuenta_bancaria_id,
      elem->>'caja_fondo_id' AS caja_fondo_id
    FROM jsonb_array_elements(p_pagos) AS elem
  LOOP
    IF v_pago.monto IS NULL OR v_pago.monto <= 0 THEN
      CONTINUE;
    END IF;

    v_prov := CASE
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('Tarjeta', 'Terminal', 'Clip', 'Point') THEN 'Tarjeta'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('Transferencia', 'SPEI') THEN 'Transferencia'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('KueskiPay', 'Kueski') THEN 'KueskiPay'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) = 'Atrato' THEN 'Atrato'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) = 'Stripe' THEN 'Stripe'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('Mercado Pago', 'MSI') THEN 'Mercado Pago'
      ELSE 'Efectivo'
    END;

    v_det := COALESCE(v_pago.detalle, v_pago.metodo || ' en Caja');
    v_ref := COALESCE(v_pago.referencia, 'ORD-' || UPPER(SUBSTRING(p_orden_id::text, 1, 8)));

    IF v_pago.cuenta_bancaria_id IS NOT NULL AND v_pago.cuenta_bancaria_id != '' THEN
      v_cuenta_bancaria_id := v_pago.cuenta_bancaria_id::UUID;
    ELSE
      v_cuenta_bancaria_id := NULL;
    END IF;

    IF v_pago.caja_fondo_id IS NOT NULL AND v_pago.caja_fondo_id != '' THEN
      v_caja_fondo_id := v_pago.caja_fondo_id::UUID;
    ELSIF v_prov = 'Efectivo' THEN
      v_caja_fondo_id := v_fondo_operativo_id;
    ELSE
      v_caja_fondo_id := NULL;
    END IF;

    INSERT INTO public.pagos_orden (
      orden_servicio_id,
      empresa_id,
      sucursal_id,
      monto_total,
      proveedor_pago,
      metodo_detalle,
      referencia,
      estatus,
      fecha_pago,
      caja_turno_id,
      cuenta_bancaria_id,
      caja_fondo_id
    ) VALUES (
      p_orden_id,
      v_empresa_id,
      v_sucursal_id,
      v_pago.monto,
      v_prov,
      v_det,
      v_ref,
      'Aprobado',
      timezone('utc'::text, now()),
      v_active_turno_id,
      v_cuenta_bancaria_id,
      v_caja_fondo_id
    );

    -- Incrementar saldo del fondo al recibir efectivo
    IF v_prov = 'Efectivo' AND v_caja_fondo_id IS NOT NULL THEN
      UPDATE public.caja_fondos
      SET saldo_actual = saldo_actual + v_pago.monto, updated_at = now()
      WHERE id = v_caja_fondo_id;
    END IF;

    v_pagos_count := v_pagos_count + 1;
  END LOOP;

  -- 2. Calcular total pagado activo
  SELECT COALESCE(SUM(monto_total), 0)
  INTO v_nuevo_pagado
  FROM public.pagos_orden
  WHERE orden_servicio_id = p_orden_id
    AND estatus IN ('Aprobado', 'COMPLETADO')
    AND deleted_at IS NULL;

  -- 3. Calcular total de la orden
  SELECT COALESCE(SUM(precio_cobrado), 0) INTO v_serv_total
  FROM public.orden_servicio_servicios
  WHERE orden_servicio_id = p_orden_id AND (estatus_aprobacion IS NULL OR estatus_aprobacion <> 'Diferido');

  SELECT COALESCE(SUM(COALESCE(subtotal, cantidad * precio_unitario)), 0) INTO v_ref_total
  FROM public.orden_servicio_refacciones
  WHERE orden_servicio_id = p_orden_id AND (estatus_aprobacion IS NULL OR estatus_aprobacion <> 'Diferido');

  IF v_cot_id IS NOT NULL THEN
    SELECT COALESCE(SUM(subtotal), 0) INTO v_cot_total
    FROM public.detalles_cotizacion
    WHERE cotizacion_id = v_cot_id AND (estatus_aprobacion IS NULL OR estatus_aprobacion <> 'Diferido');
  END IF;

  v_total_orden := v_serv_total + v_ref_total + v_cot_total;

  IF v_total_orden > 0 AND v_nuevo_pagado >= (v_total_orden - 0.5) THEN
    v_nuevo_estatus := 'Pagado';
  ELSIF v_nuevo_pagado > 0 THEN
    v_nuevo_estatus := 'Parcial';
  ELSE
    v_nuevo_estatus := 'Pendiente';
  END IF;

  UPDATE public.ordenes_servicio
  SET
    estatus_pago = v_nuevo_estatus,
    updated_at = timezone('utc'::text, now())
  WHERE id = p_orden_id;

  RETURN jsonb_build_object(
    'success', true,
    'orden_id', p_orden_id,
    'total_orden', v_total_orden,
    'nuevo_pagado', v_nuevo_pagado,
    'estatus_pago', v_nuevo_estatus,
    'pagos_registrados', v_pagos_count,
    'turno_id', v_active_turno_id
  );
END;
$$;
