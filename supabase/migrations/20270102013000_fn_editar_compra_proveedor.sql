-- RPC atómico para editar un comprobante de compra de proveedor (con candado de turno cerrado y CxP con abonos)
CREATE OR REPLACE FUNCTION public.fn_editar_compra_proveedor(
  p_compra_id uuid,
  p_folio_ticket_nota text,
  p_descripcion text,
  p_monto_costo numeric,
  p_meses_garantia integer,
  p_fecha_vencimiento_garantia date,
  p_evidencia_url text DEFAULT NULL,
  p_evidencia_storage_path text DEFAULT NULL,
  p_evidencia_tipo text DEFAULT NULL,
  p_motivo text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_compra RECORD;
  v_turno_estatus TEXT;
  v_monto_cambio BOOLEAN;
  v_delta NUMERIC := 0;
  v_motivo_limpio TEXT := NULLIF(btrim(COALESCE(p_motivo, '')), '');
  v_nuevo_monto NUMERIC := ROUND(COALESCE(p_monto_costo, 0), 2);
BEGIN
  SELECT *
  INTO v_compra
  FROM public.compras_proveedores
  WHERE id = p_compra_id
  FOR UPDATE;

  IF v_compra.id IS NULL THEN
    RAISE EXCEPTION 'Comprobante de compra no encontrado';
  END IF;

  IF NOT (public.is_superadmin() OR v_compra.empresa_id = public.get_my_empresa_id()) THEN
    RAISE EXCEPTION 'No tienes permiso para editar este comprobante';
  END IF;

  PERFORM public.fn_assert_tenant_writable(v_compra.empresa_id);

  IF v_compra.estatus_pago = 'CANCELADO' THEN
    RAISE EXCEPTION 'No se puede editar un comprobante cancelado';
  END IF;

  IF v_nuevo_monto <= 0 THEN
    RAISE EXCEPTION 'El monto de costo debe ser mayor a cero';
  END IF;

  v_monto_cambio := ABS(v_nuevo_monto - COALESCE(v_compra.monto_costo, 0)) > 0.009;

  IF v_monto_cambio THEN
    IF v_compra.caja_movimiento_id IS NOT NULL THEN
      SELECT t.estatus
      INTO v_turno_estatus
      FROM public.caja_movimientos m
      LEFT JOIN public.caja_turnos t ON t.id = m.turno_id
      WHERE m.id = v_compra.caja_movimiento_id;

      IF v_turno_estatus IS NOT NULL AND UPPER(v_turno_estatus) <> 'ABIERTO' THEN
        RAISE EXCEPTION 'No se puede modificar el monto porque el pago pertenece a un turno de caja ya cerrado (Corte Z).';
      END IF;

      UPDATE public.caja_movimientos
      SET monto = v_nuevo_monto
      WHERE id = v_compra.caja_movimiento_id;
    END IF;

    IF v_compra.fuente_pago = 'CREDITO_PENDIENTE' THEN
      IF v_compra.estatus_pago = 'PAGADO'
         OR COALESCE(v_compra.monto_pagado, 0) > 0.009
         OR COALESCE(v_compra.monto_saldo_pendiente, 0) < COALESCE(v_compra.monto_costo, 0) - 0.009 THEN
        RAISE EXCEPTION 'No se puede modificar el monto de una compra a crédito que ya tiene abonos registrados.';
      END IF;

      v_delta := v_nuevo_monto - COALESCE(v_compra.monto_costo, 0);

      UPDATE public.proveedores
      SET saldo_deudor_actual = GREATEST(0, COALESCE(saldo_deudor_actual, 0) + v_delta),
          updated_at = timezone('utc'::text, now())
      WHERE id = v_compra.proveedor_id;
    END IF;
  END IF;

  UPDATE public.compras_proveedores
  SET folio_ticket_nota = COALESCE(NULLIF(btrim(p_folio_ticket_nota), ''), folio_ticket_nota),
      descripcion = COALESCE(NULLIF(btrim(p_descripcion), ''), descripcion),
      monto_costo = v_nuevo_monto,
      monto_pagado = CASE
        WHEN fuente_pago = 'CREDITO_PENDIENTE' THEN monto_pagado
        ELSE v_nuevo_monto
      END,
      monto_saldo_pendiente = CASE
        WHEN fuente_pago = 'CREDITO_PENDIENTE' AND v_monto_cambio THEN v_nuevo_monto
        ELSE monto_saldo_pendiente
      END,
      meses_garantia = GREATEST(0, COALESCE(p_meses_garantia, meses_garantia)),
      fecha_vencimiento_garantia = COALESCE(p_fecha_vencimiento_garantia, fecha_vencimiento_garantia),
      evidencia_url = COALESCE(p_evidencia_url, evidencia_url),
      evidencia_storage_path = COALESCE(p_evidencia_storage_path, evidencia_storage_path),
      evidencia_tipo = COALESCE(p_evidencia_tipo, evidencia_tipo),
      notas_garantia = CASE
        WHEN v_motivo_limpio IS NOT NULL THEN
          CASE
            WHEN NULLIF(btrim(COALESCE(notas_garantia, '')), '') IS NOT NULL
              THEN notas_garantia || E'\n[EDITADO] ' || v_motivo_limpio
            ELSE '[EDITADO] ' || v_motivo_limpio
          END
        ELSE notas_garantia
      END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_compra_id;

  RETURN jsonb_build_object(
    'success', true,
    'monto_anterior', v_compra.monto_costo,
    'monto_nuevo', v_nuevo_monto,
    'folio_anterior', v_compra.folio_ticket_nota,
    'folio_nuevo', COALESCE(NULLIF(btrim(p_folio_ticket_nota), ''), v_compra.folio_ticket_nota)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_editar_compra_proveedor(uuid, text, text, numeric, integer, date, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_editar_compra_proveedor(uuid, text, text, numeric, integer, date, text, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.fn_editar_compra_proveedor(uuid, text, text, numeric, integer, date, text, text, text, text) TO authenticated;
