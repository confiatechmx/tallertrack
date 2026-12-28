-- Hardening Auditoría Bloques 3B.5 y 3B.6
-- 1) Unificar CHECK constraint citas_estado_check para soportar Programada y Check-in
-- 2) Default empresa_id en citas + RLS granular (DELETE restringido a admin)

ALTER TABLE public.citas
  DROP CONSTRAINT IF EXISTS citas_estado_check;

ALTER TABLE public.citas
  ADD CONSTRAINT citas_estado_check
  CHECK (estado IN ('Programada', 'Pendiente', 'Confirmada', 'Check-in', 'Llegó', 'Cancelada', 'No Asistió'));

UPDATE public.citas c
SET empresa_id = cl.empresa_id
FROM public.clientes cl
WHERE c.cliente_id = cl.id AND c.empresa_id IS NULL;

ALTER TABLE public.citas
  ALTER COLUMN empresa_id SET DEFAULT public.user_empresa_id();

DROP POLICY IF EXISTS "citas_tenant_all" ON public.citas;

DROP POLICY IF EXISTS "citas_tenant_select" ON public.citas;
CREATE POLICY "citas_tenant_select"
  ON public.citas FOR SELECT TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "citas_tenant_insert" ON public.citas;
CREATE POLICY "citas_tenant_insert"
  ON public.citas FOR INSERT TO authenticated
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "citas_tenant_update" ON public.citas;
CREATE POLICY "citas_tenant_update"
  ON public.citas FOR UPDATE TO authenticated
  USING (empresa_id = public.user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "citas_admin_delete" ON public.citas;
CREATE POLICY "citas_admin_delete"
  ON public.citas FOR DELETE TO authenticated
  USING (public.is_tenant_admin(empresa_id));
