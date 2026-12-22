-- Etapa 2 - Enforcement real en BD de SOLO_LECTURA y limites de plan (usuarios / sucursales)
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

-- 1. Trigger function: bloquear escrituras operativas si el tenant esta en SOLO_LECTURA / SUSPENDIDO / CANCELADO
CREATE OR REPLACE FUNCTION public.fn_assert_tenant_writable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid;
  v_estatus text;
  v_activo boolean;
BEGIN
  -- Permitir procesos de sistema / service_role / webhooks (sin JWT) y SuperAdmin
  IF auth.uid() IS NULL OR public.is_superadmin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  v_empresa_id := COALESCE(
    CASE WHEN TG_OP = 'DELETE' THEN OLD.empresa_id ELSE NEW.empresa_id END,
    public.user_empresa_id()
  );

  IF v_empresa_id IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  SELECT e.activo, COALESCE(ts.estatus, upper(e.custom_metadata->'suscripcion'->>'estatus'), 'ACTIVO')
  INTO v_activo, v_estatus
  FROM public.empresas e
  LEFT JOIN public.tenant_subscriptions ts ON ts.empresa_id = e.id
  WHERE e.id = v_empresa_id;

  IF v_activo = false OR upper(coalesce(v_estatus, '')) IN ('SOLO_LECTURA', 'SUSPENDIDO', 'CANCELADO') THEN
    RAISE EXCEPTION 'TENANT_READ_ONLY: Tu cuenta está en modo solo lectura. Reactiva tu suscripción en Configuración → Suscripción para registrar nuevos movimientos.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

-- Aplicar candado SOLO_LECTURA a las 6 tablas operativas criticas
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ordenes_servicio',
    'pagos_orden',
    'caja_turnos',
    'caja_movimientos',
    'clientes',
    'vehiculos'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_assert_tenant_writable ON public.%I;', tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_assert_tenant_writable BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();',
      tbl
    );
  END LOOP;
END;
$$;

-- 2. Trigger function: validar limite de sucursales activas segun plan al insertar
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
  IF auth.uid() IS NULL OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.activa = false THEN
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
    AND activa IS NOT FALSE;

  IF v_current_count >= v_max_branches THEN
    RAISE EXCEPTION 'PLAN_LIMIT_BRANCHES: Tu plan actual permite hasta % sucursal activa. Actualiza a Cadena Enterprise en Configuración → Suscripción.', v_max_branches
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_limits_sucursales ON public.sucursales;
CREATE TRIGGER trg_enforce_plan_limits_sucursales
  BEFORE INSERT ON public.sucursales
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_enforce_plan_limits_sucursales();

-- 3. Trigger function: validar limite de usuarios segun plan al insertar en perfiles
CREATE OR REPLACE FUNCTION public.fn_enforce_plan_limits_perfiles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
  v_max_users integer;
  v_current_count integer;
BEGIN
  IF auth.uid() IS NULL OR public.is_superadmin() OR upper(coalesce(NEW.rol, '')) = 'SUPERADMIN' THEN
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
  ELSIF v_plan = 'PRO' THEN
    v_max_users := 12;
  ELSE
    v_max_users := 4;
  END IF;

  SELECT count(*)::integer
  INTO v_current_count
  FROM public.perfiles
  WHERE empresa_id = NEW.empresa_id
    AND upper(coalesce(rol, '')) <> 'SUPERADMIN';

  IF v_current_count >= v_max_users THEN
    RAISE EXCEPTION 'PLAN_LIMIT_USERS: Tu plan actual permite hasta % usuarios. Actualiza tu plan en Configuración → Suscripción.', v_max_users
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_limits_perfiles ON public.perfiles;
CREATE TRIGGER trg_enforce_plan_limits_perfiles
  BEFORE INSERT ON public.perfiles
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_enforce_plan_limits_perfiles();
