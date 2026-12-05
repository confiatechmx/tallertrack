-- ==============================================================================
-- MIGRATION: 20261204100000_fix_obtener_orden_portal_publico_bloques.sql
-- DESCRIPTION:
--   1. Incluye paquete_operacion, concepto_personalizado, es_cortesia y
--      garantia_especifica en servicios y llantas de obtener_orden_portal_publico
--      para que la hoja de impresión / PDF respete los bloques de operación.
--   2. Resuelve el cliente con COALESCE(o.cliente_id, v.cliente_id) para órdenes
--      sin vehículo.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.obtener_orden_portal_publico(p_orden_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'orden', to_jsonb(o.*),
    'empresa', to_jsonb(emp.*),
    'sucursal', to_jsonb(suc.*),
    'vehiculo', to_jsonb(v.*),
    'cliente', to_jsonb(c.*),
    'mecanico', to_jsonb(mec.*),
    'asesor', to_jsonb(ase.*),
    'servicios', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', oss.id,
        'servicio_id', oss.servicio_id,
        'concepto_personalizado', oss.concepto_personalizado,
        'paquete_operacion', oss.paquete_operacion,
        'es_cortesia', oss.es_cortesia,
        'garantia_especifica', oss.garantia_especifica,
        'precio_cobrado', oss.precio_cobrado,
        'cantidad', oss.cantidad,
        'horas_labor', oss.horas_labor,
        'estatus_aprobacion', oss.estatus_aprobacion,
        'notas', oss.notas,
        'servicio', to_jsonb(st.*)
      ))
      FROM public.orden_servicio_servicios oss
      LEFT JOIN public.servicios_taller st ON st.id = oss.servicio_id
      WHERE oss.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'refacciones', COALESCE((
      SELECT jsonb_agg(to_jsonb(osr.*))
      FROM public.orden_servicio_refacciones osr
      WHERE osr.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'llantas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', dc.id,
        'cantidad', dc.cantidad,
        'precio_unitario', dc.precio_unitario,
        'subtotal', dc.subtotal,
        'estatus_aprobacion', dc.estatus_aprobacion,
        'paquete_operacion', dc.paquete_operacion,
        'es_cortesia', dc.es_cortesia,
        'garantia_especifica', dc.garantia_especifica,
        'notas', dc.notas,
        'llanta', to_jsonb(il.*)
      ))
      FROM public.cotizaciones cot
      JOIN public.detalles_cotizacion dc ON dc.cotizacion_id = cot.id
      LEFT JOIN public.inventario_llantas_base il ON il.id = dc.llanta_id
      WHERE cot.id = o.cotizacion_id
    ), '[]'::jsonb),
    'dvi', COALESCE((
      SELECT jsonb_agg(to_jsonb(d.*) ORDER BY d.created_at ASC)
      FROM public.inspecciones_dvi d
      WHERE d.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'fotos_inspeccion', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', f.id,
          'tipo_foto', f.tipo_foto,
          'etiqueta', f.etiqueta,
          'tamano_bytes', f.tamano_bytes,
          'created_at', f.created_at,
          'expira_en', f.expira_en,
          'purgado_at', f.purgado_at,
          'retener_indefinidamente', f.retener_indefinidamente
        )
        ORDER BY CASE f.tipo_foto
          WHEN 'frente' THEN 1
          WHEN 'trasera' THEN 2
          WHEN 'lateral_izq' THEN 3
          WHEN 'lateral_der' THEN 4
          WHEN 'tablero' THEN 5
          ELSE 6
        END, f.created_at ASC
      )
      FROM public.orden_fotos_inspeccion f
      WHERE f.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'pagos', COALESCE((
      SELECT jsonb_agg(to_jsonb(p.*))
      FROM public.pagos_orden p
      WHERE p.orden_servicio_id = o.id AND p.deleted_at IS NULL
    ), '[]'::jsonb)
  ) INTO v_result
  FROM public.ordenes_servicio o
  LEFT JOIN public.empresas emp ON emp.id = o.empresa_id
  LEFT JOIN public.sucursales suc ON suc.id = o.sucursal_id
  LEFT JOIN public.vehiculos v ON v.id = o.vehiculo_id
  LEFT JOIN public.clientes c ON c.id = COALESCE(o.cliente_id, v.cliente_id)
  LEFT JOIN public.empleados mec ON mec.id = o.mecanico_id
  LEFT JOIN public.empleados ase ON ase.id = o.asesor_id
  WHERE o.id = p_orden_id;

  RETURN v_result;
END;
$function$;
