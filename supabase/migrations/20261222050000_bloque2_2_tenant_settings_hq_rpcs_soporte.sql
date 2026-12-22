-- Bloque 2.2: tenant_settings (Autogestionabilidad + Perfiles de Giro), soporte_tickets y HQ RPCs

-- 1. Tabla tenant_settings (1:1 con empresas)
CREATE TABLE IF NOT EXISTS public.tenant_settings (
  empresa_id uuid PRIMARY KEY REFERENCES public.empresas(id) ON DELETE CASCADE,
  business_profile text NOT NULL DEFAULT 'llantera_servicio_rapido'
    CHECK (business_profile IN ('llantera_servicio_rapido', 'mecanica_general', 'hibrido')),
  caja_mode text NOT NULL DEFAULT 'SIMPLE'
    CHECK (caja_mode IN ('SIMPLE', 'DUAL')),
  print_format text NOT NULL DEFAULT 'THERMAL_80MM'
    CHECK (print_format IN ('LETTER', 'THERMAL_80MM', 'THERMAL_58MM')),
  portal_dvi_enabled boolean NOT NULL DEFAULT false,
  firmas_recibo_enabled boolean NOT NULL DEFAULT false,
  tolerancia_arqueo_mxn numeric(10,2) NOT NULL DEFAULT 50.00,
  profeco_rpca_numero text NULL,
  profeco_garantia_dias integer NOT NULL DEFAULT 60,
  profeco_garantia_km integer NOT NULL DEFAULT 3000,
  recibo_pie_pagina text NULL,
  whatsapp_plantilla_cotizacion text NULL,
  whatsapp_plantilla_orden_lista text NULL,
  onboarding_completado boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_settings_select" ON public.tenant_settings;
CREATE POLICY "tenant_settings_select"
  ON public.tenant_settings
  FOR SELECT
  TO authenticated
  USING (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

DROP POLICY IF EXISTS "tenant_settings_upsert" ON public.tenant_settings;
CREATE POLICY "tenant_settings_upsert"
  ON public.tenant_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

DROP POLICY IF EXISTS "tenant_settings_update" ON public.tenant_settings;
CREATE POLICY "tenant_settings_update"
  ON public.tenant_settings
  FOR UPDATE
  TO authenticated
  USING (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  )
  WITH CHECK (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

-- Backfill inicial para empresas existentes (Cova conserva DUAL + LETTER para no alterar su operación)
INSERT INTO public.tenant_settings (empresa_id, business_profile, caja_mode, print_format, onboarding_completado)
SELECT
  e.id,
  'llantera_servicio_rapido',
  CASE WHEN lower(COALESCE(e.subdominio, '')) = 'cova' OR lower(e.nombre_comercial) LIKE '%cova%' THEN 'DUAL' ELSE 'SIMPLE' END,
  CASE WHEN lower(COALESCE(e.subdominio, '')) = 'cova' OR lower(e.nombre_comercial) LIKE '%cova%' THEN 'LETTER' ELSE 'THERMAL_80MM' END,
  true
FROM public.empresas e
ON CONFLICT (empresa_id) DO NOTHING;

-- 2. Tabla soporte_tickets (Widget Soporte In-App -> Bandeja /hq)
CREATE TABLE IF NOT EXISTS public.soporte_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  asunto text NOT NULL,
  descripcion text NOT NULL,
  severidad text NOT NULL DEFAULT 'MEDIA'
    CHECK (severidad IN ('BAJA', 'MEDIA', 'ALTA', 'CRITICA')),
  estado text NOT NULL DEFAULT 'ABIERTO'
    CHECK (estado IN ('ABIERTO', 'EN_PROCESO', 'RESUELTO', 'CERRADO')),
  ruta_actual text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  respuesta_hq text NULL,
  resuelto_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_soporte_tickets_empresa_id ON public.soporte_tickets (empresa_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_soporte_tickets_estado ON public.soporte_tickets (estado, created_at DESC);

ALTER TABLE public.soporte_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "soporte_tickets_select" ON public.soporte_tickets;
CREATE POLICY "soporte_tickets_select"
  ON public.soporte_tickets
  FOR SELECT
  TO authenticated
  USING (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

DROP POLICY IF EXISTS "soporte_tickets_insert" ON public.soporte_tickets;
CREATE POLICY "soporte_tickets_insert"
  ON public.soporte_tickets
  FOR INSERT
  TO authenticated
  WITH CHECK (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

DROP POLICY IF EXISTS "soporte_tickets_update_superadmin" ON public.soporte_tickets;
CREATE POLICY "soporte_tickets_update_superadmin"
  ON public.soporte_tickets
  FOR UPDATE
  TO authenticated
  USING (public.is_superadmin())
  WITH CHECK (public.is_superadmin());

-- 3. RPC fn_hq_get_tenants_overview() — agregación server-side sin truncado de 1,000 filas
CREATE OR REPLACE FUNCTION public.fn_hq_get_tenants_overview()
RETURNS TABLE (
  empresa_id uuid,
  sucursales_count bigint,
  ordenes_count bigint,
  ordenes_7d bigint,
  vehiculos_count bigint,
  perfiles_count bigint,
  ultima_actividad_at timestamptz,
  ultimo_corte_z_at timestamptz,
  turnos_abiertos_24h bigint,
  errores_p1_24h bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Requiere rol SuperAdmin';
  END IF;

  RETURN QUERY
  SELECT
    e.id AS empresa_id,
    (SELECT COUNT(*) FROM public.sucursales s WHERE s.empresa_id = e.id) AS sucursales_count,
    (SELECT COUNT(*) FROM public.ordenes_servicio o WHERE o.empresa_id = e.id) AS ordenes_count,
    (SELECT COUNT(*) FROM public.ordenes_servicio o WHERE o.empresa_id = e.id AND o.fecha_ingreso >= now() - interval '7 days') AS ordenes_7d,
    (SELECT COUNT(*) FROM public.vehiculos v WHERE v.empresa_id = e.id) AS vehiculos_count,
    (SELECT COUNT(*) FROM public.perfiles p WHERE p.empresa_id = e.id) AS perfiles_count,
    (SELECT MAX(COALESCE(o.updated_at, o.fecha_ingreso)) FROM public.ordenes_servicio o WHERE o.empresa_id = e.id) AS ultima_actividad_at,
    (SELECT MAX(t.fecha_cierre) FROM public.caja_turnos t WHERE t.empresa_id = e.id AND t.estado = 'CERRADO') AS ultimo_corte_z_at,
    (SELECT COUNT(*) FROM public.caja_turnos t WHERE t.empresa_id = e.id AND t.estado = 'ABIERTO' AND t.fecha_apertura < now() - interval '24 hours') AS turnos_abiertos_24h,
    (SELECT COUNT(*) FROM public.hq_telemetry_events h WHERE h.empresa_id = e.id AND h.nivel_severidad = 'CRITICAL' AND h.created_at >= now() - interval '24 hours') AS errores_p1_24h
  FROM public.empresas e
  ORDER BY e.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_hq_get_tenants_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_hq_get_tenants_overview() TO authenticated;

-- 4. RPC fn_hq_provision_tenant() — alta atómica de taller en 1 clic desde /hq
CREATE OR REPLACE FUNCTION public.fn_hq_provision_tenant(
  p_nombre_comercial text,
  p_subdominio text,
  p_plan text DEFAULT 'PRO',
  p_business_profile text DEFAULT 'llantera_servicio_rapido',
  p_caja_mode text DEFAULT 'SIMPLE',
  p_ambiente text DEFAULT 'PRODUCTION',
  p_telefono text DEFAULT NULL,
  p_email_contacto text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_empresa_id uuid;
  v_sucursal_id uuid;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Requiere rol SuperAdmin';
  END IF;

  v_slug := lower(regexp_replace(trim(p_subdominio), '[^a-z0-9-]', '', 'g'));
  IF v_slug IS NULL OR length(v_slug) < 2 THEN
    RAISE EXCEPTION 'Subdominio inválido';
  END IF;

  IF EXISTS (SELECT 1 FROM public.empresas WHERE lower(subdominio) = v_slug) THEN
    RAISE EXCEPTION 'El subdominio % ya está registrado', v_slug;
  END IF;

  INSERT INTO public.empresas (
    nombre_comercial,
    subdominio,
    plan_suscripcion,
    ambiente,
    activo,
    telefono,
    email_contacto,
    color_primario,
    color_sidebar
  ) VALUES (
    trim(p_nombre_comercial),
    v_slug,
    upper(COALESCE(p_plan, 'PRO')),
    upper(COALESCE(p_ambiente, 'PRODUCTION')),
    true,
    p_telefono,
    p_email_contacto,
    '#1C3EFF',
    '#0F172A'
  ) RETURNING id INTO v_empresa_id;

  INSERT INTO public.sucursales (
    empresa_id,
    nombre,
    codigo,
    telefono,
    es_matriz,
    activa
  ) VALUES (
    v_empresa_id,
    'Matriz',
    upper(left(v_slug, 6)),
    p_telefono,
    true,
    true
  ) RETURNING id INTO v_sucursal_id;

  INSERT INTO public.tenant_domains (
    empresa_id,
    domain,
    is_primary,
    verified
  ) VALUES (
    v_empresa_id,
    v_slug || '.tallertrack.com',
    true,
    true
  ) ON CONFLICT DO NOTHING;

  INSERT INTO public.tenant_settings (
    empresa_id,
    business_profile,
    caja_mode,
    print_format,
    profeco_garantia_dias,
    profeco_garantia_km,
    onboarding_completado
  ) VALUES (
    v_empresa_id,
    COALESCE(p_business_profile, 'llantera_servicio_rapido'),
    COALESCE(p_caja_mode, 'SIMPLE'),
    'THERMAL_80MM',
    60,
    3000,
    false
  );

  -- Fondo(s) de caja por defecto
  INSERT INTO public.caja_fondos (empresa_id, sucursal_id, nombre, tipo, saldo_actual, saldo_minimo_alerta, activo)
  VALUES (v_empresa_id, v_sucursal_id, 'Caja Operativa', 'EFECTIVO', 0, 500, true);

  IF upper(COALESCE(p_caja_mode, 'SIMPLE')) = 'DUAL' THEN
    INSERT INTO public.caja_fondos (empresa_id, sucursal_id, nombre, tipo, saldo_actual, saldo_minimo_alerta, activo)
    VALUES (v_empresa_id, v_sucursal_id, 'Fondo de Reserva', 'RESERVA', 0, 2000, true);
  END IF;

  -- Métodos de pago base
  INSERT INTO public.configuracion_pagos (empresa_id, proveedor, comision_porcentaje, activo) VALUES
    (v_empresa_id, 'Efectivo', 0.00, true),
    (v_empresa_id, 'Transferencia', 0.00, true),
    (v_empresa_id, 'Mercado Pago', 3.50, true),
    (v_empresa_id, 'Stripe', 3.50, true);

  RETURN jsonb_build_object(
    'empresa_id', v_empresa_id,
    'sucursal_id', v_sucursal_id,
    'domain', v_slug || '.tallertrack.com',
    'business_profile', COALESCE(p_business_profile, 'llantera_servicio_rapido'),
    'caja_mode', COALESCE(p_caja_mode, 'SIMPLE')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_hq_provision_tenant(text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_hq_provision_tenant(text, text, text, text, text, text, text, text) TO authenticated;
