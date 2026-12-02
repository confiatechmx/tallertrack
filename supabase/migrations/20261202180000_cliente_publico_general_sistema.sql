-- ==============================================================================
-- MIGRACIÓN: Cliente Base Permanente "Público en general" y Protección de Sistema
-- ==============================================================================

-- 1. Columna es_sistema e índice único parcial por empresa
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS es_sistema boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_clientes_unico_sistema_por_empresa
  ON public.clientes (empresa_id)
  WHERE es_sistema = true;

-- 2. Función interna idempotente para asegurar el cliente base y su vehículo mostrador
CREATE OR REPLACE FUNCTION public.fn_asegurar_cliente_publico_general(p_empresa_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente_id uuid;
BEGIN
  SELECT id
    INTO v_cliente_id
    FROM public.clientes
   WHERE empresa_id = p_empresa_id
     AND es_sistema = true
   LIMIT 1;

  IF v_cliente_id IS NULL THEN
    INSERT INTO public.clientes (
      empresa_id,
      nombre,
      telefono,
      rfc,
      fuente_adquisicion,
      notas_internas,
      tags,
      es_sistema
    )
    VALUES (
      p_empresa_id,
      'Público en general',
      NULL,
      'XAXX010101000',
      'Mostrador',
      'Cliente base del sistema para ventas de mostrador y público en general.',
      ARRAY['mostrador', 'sistema']::text[],
      true
    )
    ON CONFLICT (empresa_id) WHERE es_sistema = true DO NOTHING;

    SELECT id
      INTO v_cliente_id
      FROM public.clientes
     WHERE empresa_id = p_empresa_id
       AND es_sistema = true
     LIMIT 1;
  END IF;

  IF v_cliente_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehiculos WHERE cliente_id = v_cliente_id
  ) THEN
    INSERT INTO public.vehiculos (
      empresa_id,
      cliente_id,
      marca,
      modelo,
      anio,
      placas,
      kilometraje_actual
    )
    VALUES (
      p_empresa_id,
      v_cliente_id,
      'Mostrador',
      'Venta General',
      EXTRACT(YEAR FROM now())::integer,
      NULL,
      0
    );
  END IF;

  RETURN v_cliente_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_asegurar_cliente_publico_general(uuid) FROM PUBLIC, anon, authenticated;

-- 3. Trigger automático al crear nuevas empresas
CREATE OR REPLACE FUNCTION public.trg_fn_empresa_crear_publico_general()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.fn_asegurar_cliente_publico_general(NEW.id);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_empresa_crear_publico_general() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_empresa_crear_publico_general ON public.empresas;
CREATE TRIGGER trg_empresa_crear_publico_general
  AFTER INSERT ON public.empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_empresa_crear_publico_general();

-- 4. Trigger de protección del cliente del sistema contra borrado y renombramiento
CREATE OR REPLACE FUNCTION public.trg_fn_proteger_cliente_sistema()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.es_sistema = true
       AND COALESCE(current_setting('app.allow_system_client_delete', true), '') <> 'on' THEN
      RAISE EXCEPTION 'SYSTEM_CLIENT_PROTECTED: El cliente base "Público en general" no puede eliminarse.'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.es_sistema = true THEN
      NEW.es_sistema := true;
      NEW.nombre := 'Público en general';
      NEW.empresa_id := OLD.empresa_id;
      IF NEW.rfc IS NULL OR btrim(NEW.rfc) = '' THEN
        NEW.rfc := 'XAXX010101000';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_cliente_sistema ON public.clientes;
CREATE TRIGGER trg_proteger_cliente_sistema
  BEFORE UPDATE OR DELETE ON public.clientes
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_proteger_cliente_sistema();

-- 5. Actualizar RPC de limpieza HQ para preservar/recrear "Público en general"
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

  -- 2. Pagos, compras, abonos y detalle de órdenes/cotizaciones
  DELETE FROM public.proveedores_abonos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.pagos_orden WHERE empresa_id = p_empresa_id;
  DELETE FROM public.orden_fotos_inspeccion
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.checklist_danos
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.orden_servicio_refacciones
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.orden_servicio_servicios
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.inspecciones_dvi
  WHERE orden_servicio_id IN (SELECT id FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id);
  DELETE FROM public.trabajos_diferidos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.compras_proveedores WHERE empresa_id = p_empresa_id;
  DELETE FROM public.detalles_cotizacion WHERE empresa_id = p_empresa_id;

  -- 3. Órdenes, cotizaciones, historial, citas, oportunidades, vehículos y clientes no sistema
  DELETE FROM public.ordenes_servicio WHERE empresa_id = p_empresa_id;
  DELETE FROM public.cotizaciones WHERE empresa_id = p_empresa_id;
  DELETE FROM public.historial_servicios
  WHERE vehiculo_id IN (SELECT id FROM public.vehiculos WHERE empresa_id = p_empresa_id);
  DELETE FROM public.citas
  WHERE cliente_id IN (SELECT id FROM public.clientes WHERE empresa_id = p_empresa_id);
  DELETE FROM public.oportunidades_venta
  WHERE cliente_id IN (SELECT id FROM public.clientes WHERE empresa_id = p_empresa_id);

  DELETE FROM public.vehiculos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.clientes WHERE empresa_id = p_empresa_id AND es_sistema = false;

  -- 4. Resetear saldos de fondos de caja y saldos de proveedores del tenant
  UPDATE public.caja_fondos SET saldo_actual = 0 WHERE empresa_id = p_empresa_id;
  UPDATE public.proveedores SET saldo_deudor_actual = 0 WHERE empresa_id = p_empresa_id;

  -- 5. Garantizar cliente base "Público en general" y su vehículo base
  PERFORM public.fn_asegurar_cliente_publico_general(p_empresa_id);

  RETURN jsonb_build_object(
    'success', true,
    'empresa_id', p_empresa_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_hq_limpiar_datos_tenant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_hq_limpiar_datos_tenant(uuid) TO authenticated;

-- 6. Backfill idempotente para todas las empresas existentes
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.empresas LOOP
    PERFORM public.fn_asegurar_cliente_publico_general(r.id);
  END LOOP;
END $$;
