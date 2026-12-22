-- Bloque 2.1: Cierre de fugas P0 multi-tenant en RLS (public.empresas, omnicanal y telemetría HQ)

-- 1. Revertir USING (true) en public.empresas a aislamiento estricto por tenant o SuperAdmin
DROP POLICY IF EXISTS "Usuarios pueden ver su empresa" ON public.empresas;
CREATE POLICY "Usuarios pueden ver su empresa"
  ON public.empresas
  FOR SELECT
  TO authenticated
  USING (
    id = public.user_empresa_id()
    OR public.is_superadmin()
  );

-- 2. RPC pública controlada para resolver branding por dominio/subdominio en /login (sin exponer RFC, plan ni billing)
CREATE OR REPLACE FUNCTION public.fn_get_public_tenant_branding(p_domain text)
RETURNS TABLE (
  id uuid,
  nombre_comercial text,
  logo_url text,
  color_primario text,
  color_sidebar text,
  subdominio text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.id,
    e.nombre_comercial,
    e.logo_url,
    e.color_primario,
    e.color_sidebar,
    td.dominio AS subdominio
  FROM public.tenant_domains td
  INNER JOIN public.empresas e ON e.id = td.empresa_id
  WHERE lower(td.dominio) = lower(trim(p_domain))
    AND td.verificado = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.fn_get_public_tenant_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_get_public_tenant_branding(text) TO anon, authenticated;

-- 3. Asegurar columna empresa_id en tablas omnicanal y reemplazar políticas USING (true)
ALTER TABLE public.conversaciones_omnicanal
  ADD COLUMN IF NOT EXISTS empresa_id uuid REFERENCES public.empresas(id) ON DELETE CASCADE;

ALTER TABLE public.mensajes_omnicanal
  ADD COLUMN IF NOT EXISTS empresa_id uuid REFERENCES public.empresas(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_conversaciones_omnicanal_empresa_id
  ON public.conversaciones_omnicanal (empresa_id);

CREATE INDEX IF NOT EXISTS idx_mensajes_omnicanal_empresa_id
  ON public.mensajes_omnicanal (empresa_id);

DROP POLICY IF EXISTS "Permitir todo a usuarios autenticados" ON public.conversaciones_omnicanal;
CREATE POLICY "conversaciones_tenant_isolation"
  ON public.conversaciones_omnicanal
  FOR ALL
  TO authenticated
  USING (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  )
  WITH CHECK (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

DROP POLICY IF EXISTS "Permitir todo a usuarios autenticados" ON public.mensajes_omnicanal;
CREATE POLICY "mensajes_tenant_isolation"
  ON public.mensajes_omnicanal
  FOR ALL
  TO authenticated
  USING (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  )
  WITH CHECK (
    empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );

-- 4. Restringir INSERT en hq_telemetry_events para que un tenant no pueda inyectar eventos a nombre de otro
DROP POLICY IF EXISTS "hq_telemetry_authenticated_insert" ON public.hq_telemetry_events;
CREATE POLICY "hq_telemetry_authenticated_insert"
  ON public.hq_telemetry_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    empresa_id IS NULL
    OR empresa_id = public.user_empresa_id()
    OR public.is_superadmin()
  );
