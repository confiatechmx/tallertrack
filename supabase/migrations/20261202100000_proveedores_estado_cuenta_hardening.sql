-- ==============================================================================
-- MIGRATION: 20261202100000_proveedores_estado_cuenta_hardening.sql
-- DESCRIPTION: Blindaje financiero CxP, datos bancarios opcionales de proveedor,
--              actualización de trigger de abonos (turno automático + Fondo Reserva),
--              RPCs atómicos para abono multi-ticket y cancelación de ticket,
--              e índices compuestos/parciales para rendimiento.
-- ==============================================================================

-- 1. Datos bancarios opcionales en public.proveedores para SPEI rápido
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS banco TEXT;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS clabe TEXT;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS numero_cuenta TEXT;
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS beneficiario TEXT;

-- 2. Actualizar trigger de abonos a proveedores:
--    - Resuelve turno activo automáticamente si viene sucursal_id
--    - Registra egreso en caja_movimientos tanto para EFECTIVO_CAJA como para FONDO_RESERVA
--    - Propaga comprobante_url al movimiento de caja
CREATE OR REPLACE FUNCTION public.fn_trg_abono_proveedor_proc()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_mov_id UUID;
    v_proveedor_nombre TEXT;
    v_turno_id UUID;
    v_fondo_operativo_id UUID;
    v_fondo_reserva_id UUID;
BEGIN
    SELECT nombre_comercial INTO v_proveedor_nombre
    FROM public.proveedores
    WHERE id = NEW.proveedor_id;

    -- Resolver turno abierto si no viene explícito
    IF NEW.caja_turno_id IS NULL AND NEW.sucursal_id IS NOT NULL THEN
        SELECT id INTO v_turno_id
        FROM public.caja_turnos
        WHERE sucursal_id = NEW.sucursal_id AND estado = 'ABIERTO'
        ORDER BY fecha_apertura DESC
        LIMIT 1;
        NEW.caja_turno_id := v_turno_id;
    ELSE
        v_turno_id := NEW.caja_turno_id;
    END IF;

    -- Si el abono se hace en efectivo de caja chica
    IF NEW.metodo_pago = 'EFECTIVO_CAJA' AND NEW.caja_movimiento_id IS NULL THEN
        IF NEW.sucursal_id IS NOT NULL THEN
            SELECT id INTO v_fondo_operativo_id
            FROM public.caja_fondos
            WHERE sucursal_id = NEW.sucursal_id AND tipo = 'OPERATIVO'
            LIMIT 1;
        END IF;

        NEW.caja_fondo_id := COALESCE(NEW.caja_fondo_id, v_fondo_operativo_id);

        INSERT INTO public.caja_movimientos (
            empresa_id,
            sucursal_id,
            caja_turno_id,
            caja_fondo_id,
            tipo,
            categoria,
            concepto,
            monto,
            metodo,
            comprobante_url,
            usuario_id
        ) VALUES (
            NEW.empresa_id,
            NEW.sucursal_id,
            v_turno_id,
            NEW.caja_fondo_id,
            'EGRESO',
            'PAGO_PROVEEDOR_CREDITO',
            'Abono a Proveedor: ' || COALESCE(v_proveedor_nombre, 'Externo') || ' | Ref: ' || COALESCE(NEW.referencia, 'S/R'),
            NEW.monto,
            'Efectivo',
            NEW.comprobante_url,
            NEW.usuario_id
        ) RETURNING id INTO v_mov_id;

        NEW.caja_movimiento_id := v_mov_id;

    ELSIF NEW.metodo_pago = 'FONDO_RESERVA' AND NEW.caja_movimiento_id IS NULL THEN
        IF NEW.sucursal_id IS NOT NULL THEN
            SELECT id INTO v_fondo_reserva_id
            FROM public.caja_fondos
            WHERE sucursal_id = NEW.sucursal_id AND tipo = 'RESERVA'
            LIMIT 1;
        END IF;

        NEW.caja_fondo_id := COALESCE(NEW.caja_fondo_id, v_fondo_reserva_id);

        INSERT INTO public.caja_movimientos (
            empresa_id,
            sucursal_id,
            caja_turno_id,
            caja_fondo_id,
            tipo,
            categoria,
            concepto,
            monto,
            metodo,
            comprobante_url,
            usuario_id
        ) VALUES (
            NEW.empresa_id,
            NEW.sucursal_id,
            v_turno_id,
            NEW.caja_fondo_id,
            'EGRESO',
            'PAGO_PROVEEDOR_RESERVA',
            'Abono a Proveedor (Fondo Reserva): ' || COALESCE(v_proveedor_nombre, 'Externo') || ' | Ref: ' || COALESCE(NEW.referencia, 'S/R'),
            NEW.monto,
            'Efectivo',
            NEW.comprobante_url,
            NEW.usuario_id
        ) RETURNING id INTO v_mov_id;

        NEW.caja_movimiento_id := v_mov_id;
    END IF;

    -- Reducir saldo deudor del proveedor
    UPDATE public.proveedores
    SET saldo_deudor_actual = GREATEST(0, saldo_deudor_actual - NEW.monto),
        updated_at = timezone('utc'::text, now())
    WHERE id = NEW.proveedor_id;

    -- Si está ligado a una compra específica, actualizar su saldo
    IF NEW.compra_id IS NOT NULL THEN
        UPDATE public.compras_proveedores
        SET monto_pagado = monto_pagado + NEW.monto,
            monto_saldo_pendiente = GREATEST(0, monto_saldo_pendiente - NEW.monto),
            estatus_pago = CASE
                WHEN GREATEST(0, monto_saldo_pendiente - NEW.monto) = 0 THEN 'PAGADO'
                ELSE 'PARCIAL'
            END,
            updated_at = timezone('utc'::text, now())
        WHERE id = NEW.compra_id;
    END IF;

    RETURN NEW;
END;
$$;

-- 3. RPC atómico para registrar abonos a múltiples tickets en una sola transacción
CREATE OR REPLACE FUNCTION public.fn_registrar_abono_multi_ticket(
    p_empresa_id UUID,
    p_proveedor_id UUID,
    p_metodo_pago TEXT,
    p_items JSONB DEFAULT '[]'::jsonb,
    p_monto_general_adicional NUMERIC DEFAULT 0,
    p_sucursal_id UUID DEFAULT NULL,
    p_caja_turno_id UUID DEFAULT NULL,
    p_caja_fondo_id UUID DEFAULT NULL,
    p_referencia TEXT DEFAULT NULL,
    p_comprobante_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_prov_id UUID;
    v_item JSONB;
    v_compra_id UUID;
    v_monto NUMERIC;
    v_folio TEXT;
    v_ref_base TEXT := NULLIF(btrim(COALESCE(p_referencia, '')), '');
    v_ref_final TEXT;
    v_total_items INT := 0;
    v_abono_row JSONB;
    v_abonos JSONB := '[]'::jsonb;
    v_valid_compra UUID;
BEGIN
    -- Bloquear fila del proveedor para evitar condiciones de carrera en saldo_deudor_actual
    SELECT id INTO v_prov_id
    FROM public.proveedores
    WHERE id = p_proveedor_id
      AND empresa_id = p_empresa_id
    FOR UPDATE;

    IF v_prov_id IS NULL THEN
        RAISE EXCEPTION 'Proveedor no encontrado o no pertenece a la empresa actual';
    END IF;

    -- Contar ítems válidos (> 0)
    SELECT COUNT(*) INTO v_total_items
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) AS elem
    WHERE COALESCE((elem->>'monto')::numeric, 0) > 0;

    IF v_total_items = 0 AND COALESCE(p_monto_general_adicional, 0) <= 0 THEN
        RAISE EXCEPTION 'El monto total del abono debe ser mayor a cero';
    END IF;

    -- Insertar abono por cada ticket
    FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb))
    LOOP
        v_monto := ROUND(COALESCE((v_item->>'monto')::numeric, 0), 2);
        IF v_monto <= 0 THEN
            CONTINUE;
        END IF;

        v_compra_id := (v_item->>'compra_id')::uuid;
        v_folio := NULLIF(btrim(COALESCE(v_item->>'folio_ticket_nota', '')), '');

        SELECT id INTO v_valid_compra
        FROM public.compras_proveedores
        WHERE id = v_compra_id
          AND empresa_id = p_empresa_id
          AND proveedor_id = p_proveedor_id
          AND estatus_pago <> 'CANCELADO'
        FOR UPDATE;

        IF v_valid_compra IS NULL THEN
            RAISE EXCEPTION 'Ticket % no válido o cancelado para este proveedor', v_compra_id;
        END IF;

        v_ref_final := v_ref_base;
        IF v_total_items > 1 AND v_folio IS NOT NULL THEN
            IF v_ref_final IS NOT NULL THEN
                v_ref_final := v_ref_final || ' (Ticket #' || v_folio || ')';
            ELSE
                v_ref_final := '(Ticket #' || v_folio || ')';
            END IF;
        END IF;

        INSERT INTO public.proveedores_abonos (
            empresa_id,
            sucursal_id,
            caja_turno_id,
            caja_fondo_id,
            proveedor_id,
            compra_id,
            monto,
            metodo_pago,
            referencia,
            comprobante_url
        ) VALUES (
            p_empresa_id,
            p_sucursal_id,
            p_caja_turno_id,
            p_caja_fondo_id,
            p_proveedor_id,
            v_compra_id,
            v_monto,
            p_metodo_pago,
            v_ref_final,
            p_comprobante_url
        )
        RETURNING to_jsonb(proveedores_abonos.*) INTO v_abono_row;

        v_abonos := v_abonos || jsonb_build_array(v_abono_row);
    END LOOP;

    -- Insertar excedente o abono general sin ticket asignado
    IF COALESCE(p_monto_general_adicional, 0) > 0 THEN
        v_ref_final := CASE
            WHEN v_ref_base IS NOT NULL THEN v_ref_base || ' (Abono general)'
            ELSE 'Abono general a cuenta corriente'
        END;

        INSERT INTO public.proveedores_abonos (
            empresa_id,
            sucursal_id,
            caja_turno_id,
            caja_fondo_id,
            proveedor_id,
            compra_id,
            monto,
            metodo_pago,
            referencia,
            comprobante_url
        ) VALUES (
            p_empresa_id,
            p_sucursal_id,
            p_caja_turno_id,
            p_caja_fondo_id,
            p_proveedor_id,
            NULL,
            ROUND(p_monto_general_adicional, 2),
            p_metodo_pago,
            v_ref_final,
            p_comprobante_url
        )
        RETURNING to_jsonb(proveedores_abonos.*) INTO v_abono_row;

        v_abonos := v_abonos || jsonb_build_array(v_abono_row);
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'abonos', v_abonos
    );
END;
$$;

-- 4. RPC atómico para anular/cancelar una compra a proveedor y revertir su saldo pendiente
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
    v_motivo_limpio TEXT := COALESCE(NULLIF(btrim(COALESCE(p_motivo, '')), ''), 'Sin motivo especificado');
BEGIN
    SELECT id, proveedor_id, estatus_pago, monto_saldo_pendiente, notas_garantia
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

    UPDATE public.compras_proveedores
    SET estatus_pago = 'CANCELADO',
        monto_saldo_pendiente = 0,
        notas_garantia = CASE
            WHEN NULLIF(btrim(COALESCE(notas_garantia, '')), '') IS NOT NULL
                THEN notas_garantia || E'\n[CANCELADO] ' || v_motivo_limpio
            ELSE '[CANCELADO] ' || v_motivo_limpio
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_compra_id;

    IF v_saldo_previo > 0 THEN
        UPDATE public.proveedores
        SET saldo_deudor_actual = GREATEST(0, saldo_deudor_actual - v_saldo_previo),
            updated_at = timezone('utc'::text, now())
        WHERE id = v_compra.proveedor_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'saldo_revertido', v_saldo_previo
    );
END;
$$;

-- 5. Índices compuestos y parciales para rendimiento de consultas CxP y Estado de Cuenta
CREATE INDEX IF NOT EXISTS idx_compras_proveedores_empresa_created
    ON public.compras_proveedores (empresa_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_compras_proveedores_pendientes
    ON public.compras_proveedores (empresa_id, proveedor_id, fecha_limite_pago ASC)
    WHERE monto_saldo_pendiente > 0 AND estatus_pago <> 'CANCELADO';

CREATE INDEX IF NOT EXISTS idx_proveedores_abonos_empresa_fecha
    ON public.proveedores_abonos (empresa_id, fecha_abono DESC);

CREATE INDEX IF NOT EXISTS idx_proveedores_abonos_compra
    ON public.proveedores_abonos (compra_id)
    WHERE compra_id IS NOT NULL;
