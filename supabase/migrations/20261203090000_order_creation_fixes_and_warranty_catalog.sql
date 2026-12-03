-- ==============================================================================
-- MIGRATION: 20261203090000_order_creation_fixes_and_warranty_catalog.sql
-- DESCRIPTION:
--   1. Permite vehiculos.anio nullable para evitar año prellenado erróneo.
--   2. Agrega cliente_id a ordenes_servicio y permite vehiculo_id nullable
--      para órdenes sin vehículo (venta de rines, refacciones, mostrador).
--   3. Agrega notas a orden_servicio_refacciones y detalles_cotizacion para
--      observaciones editables en todos los conceptos.
--   4. Crea catálogo autogestionable tenant_plazos_garantia con RLS y seed.
-- ==============================================================================

-- 1. vehiculos.anio nullable
ALTER TABLE public.vehiculos
  ALTER COLUMN anio DROP NOT NULL;

-- 2. ordenes_servicio: cliente_id + vehiculo_id nullable
ALTER TABLE public.ordenes_servicio
  ADD COLUMN IF NOT EXISTS cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL;

ALTER TABLE public.ordenes_servicio
  ALTER COLUMN vehiculo_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ordenes_servicio_cliente_id
  ON public.ordenes_servicio(cliente_id);

UPDATE public.ordenes_servicio o
SET cliente_id = v.cliente_id
FROM public.vehiculos v
WHERE o.vehiculo_id = v.id
  AND o.cliente_id IS NULL;

-- 3. notas en refacciones y llantas de orden
ALTER TABLE public.orden_servicio_refacciones
  ADD COLUMN IF NOT EXISTS notas TEXT;

ALTER TABLE public.detalles_cotizacion
  ADD COLUMN IF NOT EXISTS notas TEXT;

-- 4. Catálogo autogestionable de plazos de garantía por tenant
CREATE TABLE IF NOT EXISTS public.tenant_plazos_garantia (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_tenant_plazos_garantia_empresa
  ON public.tenant_plazos_garantia(empresa_id, activo, orden);

ALTER TABLE public.tenant_plazos_garantia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Aislamiento SaaS tenant_plazos_garantia" ON public.tenant_plazos_garantia;
CREATE POLICY "Aislamiento SaaS tenant_plazos_garantia" ON public.tenant_plazos_garantia
  FOR ALL TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

-- Seed inicial para empresas existentes que aún no tienen plazos configurados
INSERT INTO public.tenant_plazos_garantia (empresa_id, nombre, orden, activo)
SELECT e.id, v.nombre, v.orden, true
FROM public.empresas e
CROSS JOIN (
  VALUES
    ('30 días', 1),
    ('60 días', 2),
    ('90 días (3 meses)', 3),
    ('6 meses', 4),
    ('1 año', 5),
    ('2 años', 6),
    ('5 años', 7)
) AS v(nombre, orden)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tenant_plazos_garantia t WHERE t.empresa_id = e.id
);
