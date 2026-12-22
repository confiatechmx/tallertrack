-- Etapa 2 - Stripe Billing MX, Idempotencia Webhook, Dunning y Clickwrap SaaS
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

-- 1. Tabla de suscripciones SaaS por tenant (estado canonico sincronizado con Stripe)
CREATE TABLE IF NOT EXISTS public.tenant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL UNIQUE REFERENCES public.empresas(id) ON DELETE CASCADE,
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text UNIQUE,
  plan text NOT NULL DEFAULT 'STARTER' CHECK (plan IN ('STARTER', 'PRO', 'ENTERPRISE')),
  intervalo text NOT NULL DEFAULT 'month' CHECK (intervalo IN ('month', 'year')),
  estatus text NOT NULL DEFAULT 'TRIAL' CHECK (estatus IN ('TRIAL', 'ACTIVO', 'GRACIA', 'SOLO_LECTURA', 'SUSPENDIDO', 'CANCELADO')),
  monto_mxn numeric(10, 2) NOT NULL DEFAULT 1290.00,
  moneda text NOT NULL DEFAULT 'mxn',
  periodo_actual_inicio timestamptz,
  periodo_actual_fin timestamptz,
  gracia_hasta timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_subscriptions_select_own_or_superadmin" ON public.tenant_subscriptions;
CREATE POLICY "tenant_subscriptions_select_own_or_superadmin"
  ON public.tenant_subscriptions
  FOR SELECT
  TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "tenant_subscriptions_superadmin_write" ON public.tenant_subscriptions;
CREATE POLICY "tenant_subscriptions_superadmin_write"
  ON public.tenant_subscriptions
  FOR ALL
  TO authenticated
  USING (public.is_superadmin())
  WITH CHECK (public.is_superadmin());

-- Backfill inicial desde empresas existentes
INSERT INTO public.tenant_subscriptions (empresa_id, plan, estatus, monto_mxn)
SELECT
  e.id,
  CASE
    WHEN upper(coalesce(e.plan_suscripcion, 'STARTER')) IN ('STARTER', 'PRO', 'ENTERPRISE')
      THEN upper(e.plan_suscripcion)
    WHEN upper(coalesce(e.plan_suscripcion, '')) = 'BASICO' THEN 'STARTER'
    ELSE 'STARTER'
  END,
  CASE
    WHEN e.activo = false THEN 'SUSPENDIDO'
    WHEN upper(coalesce(e.custom_metadata->'suscripcion'->>'estatus', '')) IN ('TRIAL', 'ACTIVO', 'GRACIA', 'SOLO_LECTURA', 'SUSPENDIDO', 'CANCELADO')
      THEN upper(e.custom_metadata->'suscripcion'->>'estatus')
    ELSE 'TRIAL'
  END,
  CASE
    WHEN upper(coalesce(e.plan_suscripcion, '')) = 'ENTERPRISE' THEN 4490.00
    WHEN upper(coalesce(e.plan_suscripcion, '')) = 'PRO' THEN 2290.00
    ELSE 1290.00
  END
FROM public.empresas e
ON CONFLICT (empresa_id) DO NOTHING;

-- 2. Tabla de idempotencia para webhooks de Stripe
CREATE TABLE IF NOT EXISTS public.stripe_events (
  id text PRIMARY KEY,
  type text NOT NULL,
  empresa_id uuid REFERENCES public.empresas(id) ON DELETE SET NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stripe_events_superadmin_read" ON public.stripe_events;
CREATE POLICY "stripe_events_superadmin_read"
  ON public.stripe_events
  FOR SELECT
  TO authenticated
  USING (public.is_superadmin());

-- 3. Registro inmutable de aceptacion clickwrap (Terminos + Aviso de Privacidad)
CREATE TABLE IF NOT EXISTS public.terminos_aceptaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  version_terminos text NOT NULL,
  version_privacidad text NOT NULL,
  user_agent text,
  aceptado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, version_terminos, version_privacidad)
);

ALTER TABLE public.terminos_aceptaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "terminos_aceptaciones_select_own_or_superadmin" ON public.terminos_aceptaciones;
CREATE POLICY "terminos_aceptaciones_select_own_or_superadmin"
  ON public.terminos_aceptaciones
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR (empresa_id = public.user_empresa_id() AND public.is_superadmin()) OR public.is_superadmin());

DROP POLICY IF EXISTS "terminos_aceptaciones_insert_own" ON public.terminos_aceptaciones;
CREATE POLICY "terminos_aceptaciones_insert_own"
  ON public.terminos_aceptaciones
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND empresa_id = public.user_empresa_id());
