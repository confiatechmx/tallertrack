-- ==============================================================================
-- MIGRATION: 20261202103000_proveedores_cancelacion_caja_y_triggers_sec.sql
-- DESCRIPTION: Reversión de caja_movimientos y desvinculación de refacciones al
--              cancelar compras de proveedor; endurecimiento de search_path y
--              permisos EXECUTE en funciones trigger SECURITY DEFINER.
-- ==============================================================================

-- 1. Actualizar fn_cancelar_compra_proveedor para revertir caja y desvincular refacciones
CREATE OR REPLACE FUNCTION public.fn_cancelar_compra_proveedor(
    p_compra_id UUID,
    p_motivo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_compra RECORD;
    v_saldo_previo NUMERIC := 0;
    v_caja_mov_id UUID;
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

    -- Si la compra generó un egreso en caja_movimientos (Caja Chica o Fondo Reserva), revertirlo
    IF v_caja_mov_id IS NOT NULL THEN
        DELETE FROM public.caja_movimientos
        WHERE id = v_caja_mov_id;
    END IF;

    -- Desvincular refacciones de órdenes asociadas a este ticket anulado
    UPDATE public.orden_servicio_refacciones
    SET compra_proveedor_id = NULL,
        folio_ticket_nota = NULL
    WHERE compra_proveedor_id = p_compra_id;

    -- Revertir saldo deudor si estaba a crédito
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
$$;

-- 2. Endurecer triggers SECURITY DEFINER (fijar search_path y revocar RPC directo)
ALTER FUNCTION public.fn_trg_compra_proveedor_proc() SET search_path = public;
ALTER FUNCTION public.fn_trg_abono_proveedor_proc() SET search_path = public;

REVOKE ALL ON FUNCTION public.fn_trg_compra_proveedor_proc() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_trg_abono_proveedor_proc() FROM PUBLIC, anon, authenticated;
