-- ==============================================================================
-- MIGRACIÓN ADITIVA: Inspección Visual Fotográfica de Ingreso + Expiración
-- ==============================================================================

-- 1. Extensiones requeridas para programación y ejecución de purga diaria
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 2. Columna fecha_entrega en ordenes_servicio
ALTER TABLE public.ordenes_servicio
  ADD COLUMN IF NOT EXISTS fecha_entrega TIMESTAMPTZ;

-- 3. Tabla public.orden_fotos_inspeccion
CREATE TABLE IF NOT EXISTS public.orden_fotos_inspeccion (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL DEFAULT public.user_empresa_id() REFERENCES public.empresas(id) ON DELETE CASCADE,
  sucursal_id UUID REFERENCES public.sucursales(id) ON DELETE SET NULL,
  orden_servicio_id UUID NOT NULL REFERENCES public.ordenes_servicio(id) ON DELETE CASCADE,
  tipo_foto TEXT NOT NULL CHECK (
    tipo_foto IN ('frente', 'trasera', 'lateral_izq', 'lateral_der', 'tablero', 'adicional')
  ),
  etiqueta TEXT,
  storage_bucket TEXT NOT NULL DEFAULT 'inspecciones-vehiculos',
  storage_path TEXT NOT NULL,
  tamano_bytes INTEGER NOT NULL DEFAULT 0,
  ancho_px INTEGER,
  alto_px INTEGER,
  subido_por UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_en TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '120 days'),
  purgado_at TIMESTAMPTZ,
  retener_indefinidamente BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_orden_fotos_inspeccion_orden_id
  ON public.orden_fotos_inspeccion (orden_servicio_id);

CREATE INDEX IF NOT EXISTS idx_orden_fotos_inspeccion_empresa_id
  ON public.orden_fotos_inspeccion (empresa_id);

CREATE INDEX IF NOT EXISTS idx_orden_fotos_inspeccion_pendientes_purga
  ON public.orden_fotos_inspeccion (expira_en)
  WHERE purgado_at IS NULL AND retener_indefinidamente = false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_orden_fotos_inspeccion_slot_fijo
  ON public.orden_fotos_inspeccion (orden_servicio_id, tipo_foto)
  WHERE tipo_foto <> 'adicional';

-- RLS Multi-Tenant estricto
ALTER TABLE public.orden_fotos_inspeccion ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'orden_fotos_inspeccion'
      AND policyname = 'Aislamiento SaaS orden_fotos_inspeccion'
  ) THEN
    CREATE POLICY "Aislamiento SaaS orden_fotos_inspeccion"
      ON public.orden_fotos_inspeccion
      FOR ALL
      TO authenticated
      USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
      WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());
  END IF;
END $$;

-- 4. Bucket privado inspecciones-vehiculos y Storage RLS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'inspecciones-vehiculos',
  'inspecciones-vehiculos',
  false,
  1048576,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Inspecciones Select Multi-Tenant'
  ) THEN
    CREATE POLICY "Inspecciones Select Multi-Tenant"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'inspecciones-vehiculos'
        AND (
          (storage.foldername(name))[1] = public.user_empresa_id()::text
          OR public.is_superadmin()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Inspecciones Insert Multi-Tenant'
  ) THEN
    CREATE POLICY "Inspecciones Insert Multi-Tenant"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'inspecciones-vehiculos'
        AND (
          (storage.foldername(name))[1] = public.user_empresa_id()::text
          OR public.is_superadmin()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Inspecciones Update Multi-Tenant'
  ) THEN
    CREATE POLICY "Inspecciones Update Multi-Tenant"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'inspecciones-vehiculos'
        AND (
          (storage.foldername(name))[1] = public.user_empresa_id()::text
          OR public.is_superadmin()
        )
      )
      WITH CHECK (
        bucket_id = 'inspecciones-vehiculos'
        AND (
          (storage.foldername(name))[1] = public.user_empresa_id()::text
          OR public.is_superadmin()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Inspecciones Delete Multi-Tenant'
  ) THEN
    CREATE POLICY "Inspecciones Delete Multi-Tenant"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'inspecciones-vehiculos'
        AND (
          (storage.foldername(name))[1] = public.user_empresa_id()::text
          OR public.is_superadmin()
        )
      );
  END IF;
END $$;

-- 5. Triggers en public.ordenes_servicio para fecha_entrega y expiración automática
CREATE OR REPLACE FUNCTION public.fn_ordenes_servicio_set_fecha_entrega()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.estado = 'Entregado' AND OLD.estado IS DISTINCT FROM 'Entregado' THEN
    NEW.fecha_entrega := COALESCE(NEW.fecha_entrega, now());
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_ordenes_servicio_set_fecha_entrega'
      AND tgrelid = 'public.ordenes_servicio'::regclass
  ) THEN
    CREATE TRIGGER trg_ordenes_servicio_set_fecha_entrega
      BEFORE UPDATE OF estado ON public.ordenes_servicio
      FOR EACH ROW
      EXECUTE FUNCTION public.fn_ordenes_servicio_set_fecha_entrega();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_ordenes_servicio_programar_expiracion_fotos()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.estado = 'Entregado' AND OLD.estado IS DISTINCT FROM 'Entregado' THEN
    UPDATE public.orden_fotos_inspeccion
    SET expira_en = now() + interval '30 days'
    WHERE orden_servicio_id = NEW.id
      AND purgado_at IS NULL
      AND retener_indefinidamente = false;
  ELSIF NEW.estado = 'Cancelado' AND OLD.estado IS DISTINCT FROM 'Cancelado' THEN
    UPDATE public.orden_fotos_inspeccion
    SET expira_en = now() + interval '7 days'
    WHERE orden_servicio_id = NEW.id
      AND purgado_at IS NULL
      AND retener_indefinidamente = false;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_ordenes_servicio_programar_expiracion_fotos'
      AND tgrelid = 'public.ordenes_servicio'::regclass
  ) THEN
    CREATE TRIGGER trg_ordenes_servicio_programar_expiracion_fotos
      AFTER UPDATE OF estado ON public.ordenes_servicio
      FOR EACH ROW
      EXECUTE FUNCTION public.fn_ordenes_servicio_programar_expiracion_fotos();
  END IF;
END $$;

-- 6. Actualizar RPC obtener_orden_portal_publico para incluir fotos_inspeccion
CREATE OR REPLACE FUNCTION public.obtener_orden_portal_publico(p_orden_id UUID)
RETURNS JSONB AS $$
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
  LEFT JOIN public.clientes c ON c.id = v.cliente_id
  LEFT JOIN public.empleados mec ON mec.id = o.mecanico_id
  LEFT JOIN public.empleados ase ON ase.id = o.asesor_id
  WHERE o.id = p_orden_id;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.obtener_orden_portal_publico(UUID) TO anon, authenticated;

-- 7. Secreto Vault + RPC de verificación + Job pg_cron diario
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets WHERE name = 'inspection_photos_cron_secret'
  ) THEN
    PERFORM vault.create_secret(
      encode(sha256((gen_random_uuid()::text || clock_timestamp()::text || random()::text)::bytea), 'hex'),
      'inspection_photos_cron_secret',
      'Token interno para purga diaria de fotos de inspección vencidas'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_verify_inspection_purge_secret(p_token text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM vault.decrypted_secrets
    WHERE name = 'inspection_photos_cron_secret'
      AND decrypted_secret = p_token
  );
$$;

REVOKE ALL ON FUNCTION public.fn_verify_inspection_purge_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_verify_inspection_purge_secret(text) TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-inspection-photos-daily'
  ) THEN
    PERFORM cron.schedule(
      'purge-expired-inspection-photos-daily',
      '0 9 * * *',
      $cron$
        SELECT net.http_post(
          url := 'https://vsgjdnwdgyirgasrwvpq.supabase.co/functions/v1/purge-expired-inspection-photos',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (
              SELECT decrypted_secret
              FROM vault.decrypted_secrets
              WHERE name = 'inspection_photos_cron_secret'
              LIMIT 1
            )
          ),
          body := '{}'::jsonb
        );
      $cron$
    );
  END IF;
END $$;
