-- Hardening Auditoria Etapa 2 & 3A - TallerTrack (vsgjdnwdgyirgasrwvpq)
-- 1. Mover llaves Facturapi a tenant_integration_secrets (fail-closed) y bloquear escritura en tenant_fiscal_config
-- 2. Agregar ordenes_servicio.factura_global_id para evitar doble timbrado en Factura Global
-- 3. Indice UNIQUE parcial en facturas_cfdi(orden_id) WHERE estatus = 'TIMBRADA'
-- 4. Endurecer RLS de escritura en tenant_integrations y tenant_settings (solo admins/owners)
-- 5. Cerrar bypass de limite de sucursales via UPDATE OF activa

-- 1. Ampliar CHECK constraint en tenant_integration_secrets y migrar llaves Facturapi
ALTER TABLE public.tenant_integration_secrets
  DROP CONSTRAINT IF EXISTS tenant_integration_secrets_provider_check;

ALTER TABLE public.tenant_integration_secrets
  ADD CONSTRAINT tenant_integration_secrets_provider_check
  CHECK (provider IN ('WHATSAPP_WABA', 'MERCADO_PAGO_POINT', 'FACTURAPI_LIVE', 'FACTURAPI_TEST'));

INSERT INTO public.tenant_integration_secrets (empresa_id, provider, access_token)
SELECT empresa_id, 'FACTURAPI_LIVE', facturapi_api_key_live
FROM public.tenant_fiscal_config
WHERE facturapi_api_key_live IS NOT NULL AND length(trim(facturapi_api_key_live)) > 0
ON CONFLICT (empresa_id, provider) DO UPDATE
  SET access_token = EXCLUDED.access_token, updated_at = now();

INSERT INTO public.tenant_integration_secrets (empresa_id, provider, access_token)
SELECT empresa_id, 'FACTURAPI_TEST', facturapi_api_key_test
FROM public.tenant_fiscal_config
WHERE facturapi_api_key_test IS NOT NULL AND length(trim(facturapi_api_key_test)) > 0
ON CONFLICT (empresa_id, provider) DO UPDATE
  SET access_token = EXCLUDED.access_token, updated_at = now();

UPDATE public.tenant_fiscal_config
SET facturapi_api_key_live = NULL,
    facturapi_api_key_test = NULL
WHERE facturapi_api_key_live IS NOT NULL OR facturapi_api_key_test IS NOT NULL;

ALTER TABLE public.tenant_fiscal_config
  DROP CONSTRAINT IF EXISTS tenant_fiscal_config_no_plaintext_keys_check;

ALTER TABLE public.tenant_fiscal_config
  ADD CONSTRAINT tenant_fiscal_config_no_plaintext_keys_check
  CHECK (facturapi_api_key_live IS NULL AND facturapi_api_key_test IS NULL);

-- 2. Trazabilidad de ordenes incluidas en Factura Global (evita doble facturacion SAT)
ALTER TABLE public.ordenes_servicio
  ADD COLUMN IF NOT EXISTS factura_global_id uuid REFERENCES public.facturas_cfdi(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_ordenes_servicio_factura_global_id
  ON public.ordenes_servicio (factura_global_id)
  WHERE factura_global_id IS NOT NULL;

-- 3. Indice UNIQUE parcial contra doble timbrado concurrente de la misma orden
CREATE UNIQUE INDEX IF NOT EXISTS idx_facturas_cfdi_orden_timbrada_unique
  ON public.facturas_cfdi (orden_id)
  WHERE estatus = 'TIMBRADA' AND orden_id IS NOT NULL;

-- 4. Helper SQL para validar rol administrativo dentro del tenant
CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_empresa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1
    FROM public.perfiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.empresa_id = p_empresa_id
      AND lower(coalesce(p.rol, '')) IN (
        'admin', 'administrador', 'owner', 'dueño', 'dueno', 'gerente', 'superadmin', 'super_admin'
      )
  );
$$;

-- Endurecer RLS de escritura en tenant_integrations (SELECT abierto al tenant, WRITE solo admins)
DROP POLICY IF EXISTS "tenant_integrations_upsert_own_or_superadmin" ON public.tenant_integrations;
DROP POLICY IF EXISTS "tenant_integrations_admin_write" ON public.tenant_integrations;
CREATE POLICY "tenant_integrations_admin_write"
  ON public.tenant_integrations
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

-- Endurecer RLS de escritura en tenant_settings (SELECT abierto al tenant, WRITE solo admins)
DROP POLICY IF EXISTS "tenant_settings_insert_own" ON public.tenant_settings;
DROP POLICY IF EXISTS "tenant_settings_update_own" ON public.tenant_settings;
DROP POLICY IF EXISTS "tenant_settings_admin_write" ON public.tenant_settings;
CREATE POLICY "tenant_settings_admin_write"
  ON public.tenant_settings
  FOR ALL
  TO authenticated
  USING (public.is_tenant_admin(empresa_id))
  WITH CHECK (public.is_tenant_admin(empresa_id));

-- 5. Cerrar bypass de limite de sucursales via UPDATE OF activa
CREATE OR REPLACE FUNCTION public.fn_enforce_plan_limits_sucursales()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
  v_max_branches integer;
  v_current_count integer;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.activa IS FALSE THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND COALESCE(OLD.activa, false) = true THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(ts.plan, upper(e.plan_suscripcion), 'STARTER')
  INTO v_plan
  FROM public.empresas e
  LEFT JOIN public.tenant_subscriptions ts ON ts.empresa_id = e.id
  WHERE e.id = NEW.empresa_id;

  v_plan := upper(coalesce(v_plan, 'STARTER'));
  IF v_plan = 'ENTERPRISE' THEN
    RETURN NEW;
  END IF;

  v_max_branches := 1;

  SELECT count(*)::integer
  INTO v_current_count
  FROM public.sucursales
  WHERE empresa_id = NEW.empresa_id
    AND activa IS NOT FALSE
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF v_current_count >= v_max_branches THEN
    RAISE EXCEPTION 'PLAN_LIMIT_BRANCHES: Tu plan actual permite hasta % sucursal activa. Actualiza a Cadena Enterprise en Configuración → Suscripción.', v_max_branches
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_limits_sucursales ON public.sucursales;
CREATE TRIGGER trg_enforce_plan_limits_sucursales
  BEFORE INSERT OR UPDATE OF activa ON public.sucursales
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_enforce_plan_limits_sucursales();
