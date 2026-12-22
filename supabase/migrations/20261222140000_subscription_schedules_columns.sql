-- Etapa 2 - Columnas para cambios de plan programados (Subscription Schedules)
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

ALTER TABLE public.tenant_subscriptions
  ADD COLUMN IF NOT EXISTS stripe_schedule_id text,
  ADD COLUMN IF NOT EXISTS pending_plan text,
  ADD COLUMN IF NOT EXISTS pending_intervalo text,
  ADD COLUMN IF NOT EXISTS pending_effective_at timestamptz;

ALTER TABLE public.tenant_subscriptions
  DROP CONSTRAINT IF EXISTS tenant_subscriptions_pending_plan_check;
ALTER TABLE public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_pending_plan_check
  CHECK (pending_plan IS NULL OR pending_plan IN ('STARTER', 'PRO', 'ENTERPRISE'));

ALTER TABLE public.tenant_subscriptions
  DROP CONSTRAINT IF EXISTS tenant_subscriptions_pending_intervalo_check;
ALTER TABLE public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_pending_intervalo_check
  CHECK (pending_intervalo IS NULL OR pending_intervalo IN ('month', 'year'));
