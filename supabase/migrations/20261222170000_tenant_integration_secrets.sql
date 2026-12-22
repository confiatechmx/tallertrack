-- Etapa 3A.3 - Boveda server-only para tokens de integraciones (WhatsApp WABA, Mercado Pago Point)
-- RLS habilitado sin politicas para 'authenticated': solo accesible via service_role en rutas API server-side.

CREATE TABLE IF NOT EXISTS public.tenant_integration_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('WHATSAPP_WABA', 'MERCADO_PAGO_POINT')),
  access_token text NOT NULL,
  extra_secrets jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, provider)
);

ALTER TABLE public.tenant_integration_secrets ENABLE ROW LEVEL SECURITY;

-- Ninguna politica para anon ni authenticated (fail-closed):
-- Solo service_role (backend API) puede leer o escribir tokens.
DROP POLICY IF EXISTS "tenant_integration_secrets_deny_all" ON public.tenant_integration_secrets;
CREATE POLICY "tenant_integration_secrets_deny_all"
  ON public.tenant_integration_secrets
  FOR ALL
  TO authenticated
  USING (false)
  WITH CHECK (false);
