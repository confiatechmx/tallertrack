-- Blindar fn_cancelar_compra_proveedor para impedir borrar movimientos de caja de un turno ya cerrado (Corte Z)
CREATE OR REPLACE FUNCTION public.fn_cancelar_compra_proveedor(p_compra_id uuid, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_compra RECORD;
    v_saldo_previo NUMERIC := 0;
    v_caja_mov_id UUID;
    v_turno_estatus TEXT;
    v_motivo_limpio TEXT := COALESCE(NULLIF(btrim(COALESCE(p_motivo, '')), ''), 'Sin motivo especificado');
BEGIN
    SELECT id, proveedor_id, estatus_pago, monto_saldo_pendiente, notas_garantia, caja_movimiento_id
    INTO v_compra
    FROM public.compras_proveedores
    WHERE id = p_compra_id
    FOR UPDATE;

    IF v_compra.id IS NULL THEN
        RAISE EXCEPTION 'Compra de proveedor no encontrada';
    END IF;

    IF v_compra.estatus_pago = 'CANCELADO' THEN
        RAISE EXCEPTION 'Este ticket ya se encuentra cancelado';
    END IF;

    v_saldo_previo := COALESCE(v_compra.monto_saldo_pendiente, 0);
    v_caja_mov_id := v_compra.caja_movimiento_id;

    -- Blindaje de inmutabilidad: jamás borrar un movimiento de caja de un turno ya cerrado (Corte Z)
    IF v_caja_mov_id IS NOT NULL THEN
        SELECT t.estatus
        INTO v_turno_estatus
        FROM public.caja_movimientos m
        LEFT JOIN public.caja_turnos t ON t.id = m.turno_id
        WHERE m.id = v_caja_mov_id;

        IF v_turno_estatus IS NOT NULL AND UPPER(v_turno_estatus) <> 'ABIERTO' THEN
            RAISE EXCEPTION 'No se puede cancelar este comprobante porque su pago en caja pertenece a un turno ya cerrado (Corte Z).';
        END IF;
    END IF;

    UPDATE public.compras_proveedores
    SET estatus_pago = 'CANCELADO',
        monto_saldo_pendiente = 0,
        caja_movimiento_id = NULL,
        notas_garantia = CASE
            WHEN NULLIF(btrim(COALESCE(notas_garantia, '')), '') IS NOT NULL
                THEN notas_garantia || E'\n[CANCELADO] ' || v_motivo_limpio
            ELSE '[CANCELADO] ' || v_motivo_limpio
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_compra_id;

    IF v_caja_mov_id IS NOT NULL THEN
        DELETE FROM public.caja_movimientos
        WHERE id = v_caja_mov_id;
    END IF;

    UPDATE public.orden_servicio_refacciones
    SET compra_proveedor_id = NULL,
        folio_ticket_nota = NULL
    WHERE compra_proveedor_id = p_compra_id;

    IF v_saldo_previo > 0 THEN
        UPDATE public.proveedores
        SET saldo_deudor_actual = GREATEST(0, saldo_deudor_actual - v_saldo_previo),
            updated_at = timezone('utc'::text, now())
        WHERE id = v_compra.proveedor_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'saldo_revertido', v_saldo_previo,
        'movimiento_caja_revertido', v_caja_mov_id IS NOT NULL
    );
END;
$function$;
