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

-- 1b. Restringir INSERT directo en public.empresas exclusivamente a SuperAdmin (onboarding usa SECURITY DEFINER crear_empresa_y_perfil)
DROP POLICY IF EXISTS "Permitir creacion de empresas a superadmin" ON public.empresas;
CREATE POLICY "Permitir creacion de empresas a superadmin"
  ON public.empresas
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_superadmin());

-- 2. RPC pública controlada para resolver branding por dominio/subdominio en /login (sin exponer RFC, plan ni billing)
CREATE OR REPLACE FUNCTION public.fn_get_public_tenant_branding(
  p_domain text DEFAULT NULL,
  p_subdomain text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  nombre_comercial text,
  subdominio text,
  logo_url text,
  logo_url_dark text,
  isotipo_url text,
  color_primario text,
  color_sidebar text,
  eslogan text,
  sitio_web text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.id,
    e.nombre_comercial,
    e.subdominio,
    e.logo_url,
    e.logo_url_dark,
    e.isotipo_url,
    e.color_primario,
    e.color_sidebar,
    e.eslogan,
    e.sitio_web
  FROM public.empresas e
  LEFT JOIN public.tenant_domains td
    ON td.empresa_id = e.id AND td.verified = true
  WHERE (p_domain IS NOT NULL AND lower(td.domain) = lower(trim(p_domain)))
     OR (p_subdomain IS NOT NULL AND lower(e.subdominio) = lower(trim(p_subdomain)))
  ORDER BY (lower(td.domain) = lower(trim(COALESCE(p_domain, '')))) DESC NULLS LAST
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.fn_get_public_tenant_branding(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_get_public_tenant_branding(text, text) TO anon, authenticated;

-- 3. Restringir INSERT en hq_telemetry_events para que un tenant no pueda inyectar eventos a nombre de otro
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
