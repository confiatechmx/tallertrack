-- ==============================================================================
-- MIGRACIÓN: Activar RLS y políticas multi-tenant estrictas en caja y bancos
-- Resuelve alertas rls_disabled_in_public y policy_exists_rls_disabled
-- ==============================================================================

ALTER TABLE public.caja_fondos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caja_turnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caja_traspasos_fondos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuentas_bancarias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caja_arqueos_denominaciones ENABLE ROW LEVEL SECURITY;

ALTER POLICY "caja_fondos_empresa_isolation"
  ON public.caja_fondos
  TO authenticated
  USING ((empresa_id = public.user_empresa_id()) OR public.is_superadmin())
  WITH CHECK ((empresa_id = public.user_empresa_id()) OR public.is_superadmin());

ALTER POLICY "caja_turnos_empresa_isolation"
  ON public.caja_turnos
  TO authenticated
  USING ((empresa_id = public.user_empresa_id()) OR public.is_superadmin())
  WITH CHECK ((empresa_id = public.user_empresa_id()) OR public.is_superadmin());

ALTER POLICY "caja_traspasos_empresa_isolation"
  ON public.caja_traspasos_fondos
  TO authenticated
  USING ((empresa_id = public.user_empresa_id()) OR public.is_superadmin())
  WITH CHECK ((empresa_id = public.user_empresa_id()) OR public.is_superadmin());

ALTER POLICY "cuentas_bancarias_empresa_isolation"
  ON public.cuentas_bancarias
  TO authenticated
  USING ((empresa_id = public.user_empresa_id()) OR public.is_superadmin())
  WITH CHECK ((empresa_id = public.user_empresa_id()) OR public.is_superadmin());

ALTER POLICY "caja_arqueos_isolation"
  ON public.caja_arqueos_denominaciones
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.caja_turnos t
      WHERE t.id = caja_arqueos_denominaciones.turno_id
        AND (t.empresa_id = public.user_empresa_id() OR public.is_superadmin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.caja_turnos t
      WHERE t.id = caja_arqueos_denominaciones.turno_id
        AND (t.empresa_id = public.user_empresa_id() OR public.is_superadmin())
    )
  );
