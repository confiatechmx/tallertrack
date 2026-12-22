-- Etapa 3A.1 - Hub de Integraciones Self-Serve, Boveda Fiscal CSD y Motor CFDI 4.0 (Facturapi)
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

-- 1. Configuracion fiscal multi-tenant por empresa (sin almacenar contraseñas CSD en texto plano)
CREATE TABLE IF NOT EXISTS public.tenant_fiscal_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL UNIQUE REFERENCES public.empresas(id) ON DELETE CASCADE,
  facturapi_org_id text,
  facturapi_api_key_live text,
  facturapi_api_key_test text,
  modo text NOT NULL DEFAULT 'TEST' CHECK (modo IN ('TEST', 'LIVE')),
  rfc text,
  razon_social text,
  regimen_fiscal text DEFAULT '601',
  codigo_postal text,
  serie_cfdi text NOT NULL DEFAULT 'TT',
  iva_frontera boolean NOT NULL DEFAULT false,
  csd_cargado boolean NOT NULL DEFAULT false,
  csd_no_certificado text,
  csd_vigencia_hasta timestamptz,
  autofactura_activa boolean NOT NULL DEFAULT true,
  autofactura_dias_limite integer NOT NULL DEFAULT 30,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tenant_fiscal_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_fiscal_config_select_own_or_superadmin" ON public.tenant_fiscal_config;
CREATE POLICY "tenant_fiscal_config_select_own_or_superadmin"
  ON public.tenant_fiscal_config
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "tenant_fiscal_config_superadmin_all" ON public.tenant_fiscal_config;
CREATE POLICY "tenant_fiscal_config_superadmin_all"
  ON public.tenant_fiscal_config
  FOR ALL
  TO authenticated
  USING (public.is_superadmin())
  WITH CHECK (public.is_superadmin());

-- 2. Registro de CFDIs 4.0 emitidos (individuales y Factura Global)
CREATE TABLE IF NOT EXISTS public.facturas_cfdi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  orden_id uuid REFERENCES public.ordenes_servicio(id) ON DELETE SET NULL,
  tipo text NOT NULL DEFAULT 'INDIVIDUAL' CHECK (tipo IN ('INDIVIDUAL', 'GLOBAL')),
  facturapi_invoice_id text,
  uuid_sat text,
  serie text,
  folio text,
  rfc_receptor text NOT NULL,
  razon_social_receptor text NOT NULL,
  regimen_receptor text NOT NULL DEFAULT '616',
  cp_receptor text NOT NULL,
  uso_cfdi text NOT NULL DEFAULT 'G03',
  forma_pago text NOT NULL DEFAULT '01',
  subtotal numeric(12, 2) NOT NULL DEFAULT 0,
  iva numeric(12, 2) NOT NULL DEFAULT 0,
  tasa_iva numeric(5, 4) NOT NULL DEFAULT 0.16,
  total numeric(12, 2) NOT NULL DEFAULT 0,
  estatus text NOT NULL DEFAULT 'TIMBRADA' CHECK (estatus IN ('TIMBRADA', 'CANCELADA', 'ERROR')),
  modo text NOT NULL DEFAULT 'TEST' CHECK (modo IN ('TEST', 'LIVE')),
  pdf_url text,
  xml_url text,
  verification_url text,
  error_mensaje text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_facturas_cfdi_empresa_created
  ON public.facturas_cfdi (empresa_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_facturas_cfdi_orden_id
  ON public.facturas_cfdi (orden_id) WHERE orden_id IS NOT NULL;

ALTER TABLE public.facturas_cfdi ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "facturas_cfdi_select_own_or_superadmin" ON public.facturas_cfdi;
CREATE POLICY "facturas_cfdi_select_own_or_superadmin"
  ON public.facturas_cfdi
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "facturas_cfdi_superadmin_all" ON public.facturas_cfdi;
CREATE POLICY "facturas_cfdi_superadmin_all"
  ON public.facturas_cfdi
  FOR ALL
  TO authenticated
  USING (public.is_superadmin())
  WITH CHECK (public.is_superadmin());

-- 3. Hub unificado de integraciones por tenant (CFDI, WhatsApp, POS)
CREATE TABLE IF NOT EXISTS public.tenant_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('CFDI_FACTURAPI', 'WHATSAPP_WABA', 'MERCADO_PAGO_POINT')),
  estatus text NOT NULL DEFAULT 'NO_CONFIGURADO' CHECK (estatus IN ('NO_CONFIGURADO', 'CONECTADO', 'ERROR', 'PAUSADO')),
  config_publica jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultima_verificacion_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, provider)
);

ALTER TABLE public.tenant_integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_integrations_select_own_or_superadmin" ON public.tenant_integrations;
CREATE POLICY "tenant_integrations_select_own_or_superadmin"
  ON public.tenant_integrations
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "tenant_integrations_upsert_own_or_superadmin" ON public.tenant_integrations;
CREATE POLICY "tenant_integrations_upsert_own_or_superadmin"
  ON public.tenant_integrations
  FOR ALL
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());
