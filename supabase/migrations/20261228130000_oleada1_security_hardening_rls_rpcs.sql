-- ============================================================================
-- OLEADA 1 — BLINDAJE DE SEGURIDAD CRÍTICA (RLS, RBAC SQL, SECURITY DEFINER)
-- ============================================================================

-- 1. PROTECCIÓN DE public.perfiles CONTRA AUTO-ESCALAMIENTO Y CAMBIO DE TENANT
CREATE OR REPLACE FUNCTION public.fn_guard_perfiles_role_empresa()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin')
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED: No está permitido cambiar la empresa asignada al perfil.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.rol IS DISTINCT FROM OLD.rol THEN
    IF NOT public.is_tenant_admin(OLD.empresa_id) THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Solo un administrador puede cambiar el rol de un usuario.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.rol ILIKE '%superadmin%' THEN
      RAISE EXCEPTION 'UNAUTHORIZED: No está permitido asignar el rol SuperAdmin.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_perfiles_role_empresa ON public.perfiles;
CREATE TRIGGER trg_guard_perfiles_role_empresa
BEFORE UPDATE ON public.perfiles
FOR EACH ROW
EXECUTE FUNCTION public.fn_guard_perfiles_role_empresa();

DROP POLICY IF EXISTS "Usuarios pueden actualizar su propio perfil" ON public.perfiles;
CREATE POLICY "Usuarios pueden actualizar su propio perfil"
  ON public.perfiles
  FOR UPDATE
  TO authenticated
  USING (
    id = auth.uid()
    OR public.is_tenant_admin(empresa_id)
    OR public.is_superadmin()
  )
  WITH CHECK (
    (id = auth.uid() AND empresa_id = public.user_empresa_id())
    OR public.is_tenant_admin(empresa_id)
    OR public.is_superadmin()
  );

-- 2. PROTECCIÓN DE public.empresas CONTRA ALTERACIÓN DE PLAN / ACTIVO / METADATA
CREATE OR REPLACE FUNCTION public.fn_guard_empresas_protected_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin')
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.activo IS DISTINCT FROM OLD.activo
     OR NEW.plan_suscripcion IS DISTINCT FROM OLD.plan_suscripcion
     OR (NEW.custom_metadata -> 'suscripcion') IS DISTINCT FROM (OLD.custom_metadata -> 'suscripcion') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Los campos de suscripción y estado de cuenta solo pueden ser modificados por Control Plane o Billing.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_empresas_protected_fields ON public.empresas;
CREATE TRIGGER trg_guard_empresas_protected_fields
BEFORE UPDATE ON public.empresas
FOR EACH ROW
EXECUTE FUNCTION public.fn_guard_empresas_protected_fields();

DROP POLICY IF EXISTS "Usuarios pueden actualizar su empresa" ON public.empresas;
CREATE POLICY "Usuarios pueden actualizar su empresa"
  ON public.empresas
  FOR UPDATE
  TO authenticated
  USING (public.is_tenant_admin(id) OR public.is_superadmin())
  WITH CHECK (public.is_tenant_admin(id) OR public.is_superadmin());

-- 3. REPARAR HARDENING DE public.tenant_settings (ELIMINAR POLÍTICAS VIEJAS QUE SOBREVIVIERON)
DROP POLICY IF EXISTS "tenant_settings_upsert" ON public.tenant_settings;
DROP POLICY IF EXISTS "tenant_settings_update" ON public.tenant_settings;

-- 4. EXTENDER CANDADO DE CRÉDITO EN public.clientes A INSERT Y UPDATE
CREATE OR REPLACE FUNCTION public.fn_guard_clientes_credit_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin')
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.credito_habilitado IS TRUE OR COALESCE(NEW.limite_credito, 0) > 0 THEN
      IF NOT public.is_tenant_admin(NEW.empresa_id) THEN
        RAISE EXCEPTION 'Solo un administrador o dueño puede habilitar línea de crédito a un cliente.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.credito_habilitado IS DISTINCT FROM OLD.credito_habilitado
     OR NEW.limite_credito IS DISTINCT FROM OLD.limite_credito
     OR NEW.dias_credito IS DISTINCT FROM OLD.dias_credito THEN
    IF NOT public.is_tenant_admin(NEW.empresa_id) THEN
      RAISE EXCEPTION 'Solo un administrador o dueño puede modificar la línea de crédito del cliente.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_clientes_credit_admin ON public.clientes;
CREATE TRIGGER trg_guard_clientes_credit_admin
BEFORE INSERT OR UPDATE ON public.clientes
FOR EACH ROW
EXECUTE FUNCTION public.fn_guard_clientes_credit_admin();

-- 5. HARDENING DE fn_assert_tenant_writable() (QUITAR BYPASS ANON + EXPIRAR GRACIA + 12 TABLAS)
CREATE OR REPLACE FUNCTION public.fn_assert_tenant_writable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid;
  v_estatus text;
  v_gracia_hasta timestamptz;
  v_activo boolean;
  v_row_json jsonb;
BEGIN
  IF COALESCE(auth.role(), '') = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin')
     OR public.is_superadmin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  v_row_json := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;

  v_empresa_id := COALESCE(
    NULLIF(v_row_json ->> 'empresa_id', '')::uuid,
    public.user_empresa_id()
  );

  IF v_empresa_id IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  SELECT
    e.activo,
    COALESCE(ts.estatus, upper(e.custom_metadata->'suscripcion'->>'estatus'), 'ACTIVO'),
    ts.gracia_hasta
  INTO v_activo, v_estatus, v_gracia_hasta
  FROM public.empresas e
  LEFT JOIN public.tenant_subscriptions ts ON ts.empresa_id = e.id
  WHERE e.id = v_empresa_id;

  IF v_activo = false
     OR upper(coalesce(v_estatus, '')) IN ('SOLO_LECTURA', 'SUSPENDIDO', 'CANCELADO')
     OR (upper(coalesce(v_estatus, '')) = 'GRACIA' AND v_gracia_hasta IS NOT NULL AND v_gracia_hasta < now()) THEN
    RAISE EXCEPTION 'TENANT_READ_ONLY: Tu cuenta está en modo solo lectura. Reactiva tu suscripción en Configuración → Suscripción para registrar nuevos movimientos.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'cotizaciones',
    'detalles_cotizacion',
    'orden_servicio_servicios',
    'orden_servicio_refacciones',
    'compras_proveedores',
    'proveedores_abonos',
    'caja_fondos',
    'caja_traspasos_fondos',
    'inventario_llantas_base',
    'liquidacion_comision_items',
    'inspecciones_dvi',
    'trabajos_diferidos'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_assert_tenant_writable ON public.%I;', v_tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_assert_tenant_writable BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_assert_tenant_writable();',
        v_tbl
      );
    END IF;
  END LOOP;
END;
$$;

-- 6. ENDURECER LAS 4 RPCs DE USUARIOS CONTRA ACCOUNT TAKEOVER ANÓNIMO / CROSS-TENANT
CREATE OR REPLACE FUNCTION public.fn_obtener_usuarios_tenant(p_empresa_id uuid)
RETURNS TABLE(
  id uuid,
  empresa_id uuid,
  sucursal_id uuid,
  nombre text,
  email text,
  rol text,
  telefono text,
  activo boolean,
  created_at timestamp with time zone,
  last_sign_in_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NOT NULL AND (public.is_tenant_admin(p_empresa_id) OR public.is_superadmin()))
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Se requieren permisos de administrador del taller.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.empresa_id,
    p.sucursal_id,
    p.nombre,
    u.email::TEXT,
    p.rol,
    p.telefono,
    (u.banned_until IS NULL OR u.banned_until < now()) AS activo,
    p.created_at,
    u.last_sign_in_at
  FROM public.perfiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.empresa_id = p_empresa_id
    AND p.rol NOT ILIKE '%superadmin%'
  ORDER BY p.nombre ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_reset_password_usuario_tenant(p_user_id uuid, p_new_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_rol TEXT;
  v_target_empresa_id UUID;
BEGIN
  SELECT rol, empresa_id INTO v_rol, v_target_empresa_id
  FROM public.perfiles
  WHERE id = p_user_id;

  IF v_rol IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'USER_NOT_FOUND', 'message', 'El usuario no existe.');
  END IF;

  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NOT NULL AND (public.is_tenant_admin(v_target_empresa_id) OR public.is_superadmin()))
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'No tienes permisos para restablecer contraseñas en este taller.');
  END IF;

  IF v_rol ILIKE '%superadmin%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHORIZED_TARGET',
      'message', 'Acceso denegado: La contraseña del SuperAdmin solo puede cambiarse desde la consola HQ.'
    );
  END IF;

  IF length(p_new_password) < 6 THEN
    RETURN jsonb_build_object('success', false, 'error', 'WEAK_PASSWORD', 'message', 'La nueva contraseña debe tener al menos 6 caracteres.');
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(p_new_password, gen_salt('bf')),
      updated_at = now()
  WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true, 'message', 'Contraseña actualizada exitosamente.');
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_actualizar_estatus_usuario_tenant(p_user_id uuid, p_activo boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_rol TEXT;
  v_nombre TEXT;
  v_target_empresa_id UUID;
BEGIN
  SELECT rol, nombre, empresa_id INTO v_rol, v_nombre, v_target_empresa_id
  FROM public.perfiles
  WHERE id = p_user_id;

  IF v_rol IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'USER_NOT_FOUND', 'message', 'El usuario no existe.');
  END IF;

  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NOT NULL AND (public.is_tenant_admin(v_target_empresa_id) OR public.is_superadmin()))
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'No tienes permisos para administrar usuarios de este taller.');
  END IF;

  IF v_rol ILIKE '%superadmin%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHORIZED_TARGET',
      'message', 'Acceso denegado: El usuario tiene rol SuperAdmin y está protegido de modificaciones por inquilinos.'
    );
  END IF;

  IF p_activo = false THEN
    UPDATE auth.users
    SET banned_until = '2099-01-01 00:00:00+00'::timestamptz,
        updated_at = now()
    WHERE id = p_user_id;
  ELSE
    UPDATE auth.users
    SET banned_until = NULL,
        updated_at = now()
    WHERE id = p_user_id;
  END IF;

  UPDATE public.empleados
  SET activo = p_activo, updated_at = now()
  WHERE nombre = v_nombre AND empresa_id = v_target_empresa_id;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'activo', p_activo,
    'message', CASE WHEN p_activo THEN 'Usuario activado.' ELSE 'Acceso de usuario revocado.' END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_crear_usuario_tenant(
  p_empresa_id uuid,
  p_sucursal_id uuid,
  p_nombre text,
  p_email text,
  p_password text,
  p_rol text,
  p_puesto text DEFAULT NULL::text,
  p_telefono text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_user_id UUID := gen_random_uuid();
  v_clean_email TEXT;
  v_clean_nombre TEXT;
  v_clean_rol TEXT;
  v_encrypted_pw TEXT;
  v_puesto TEXT;
BEGIN
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NOT NULL AND (public.is_tenant_admin(p_empresa_id) OR public.is_superadmin()))
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHORIZED',
      'message', 'Solo un administrador del taller puede crear usuarios.'
    );
  END IF;

  IF p_sucursal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sucursales WHERE id = p_sucursal_id AND empresa_id = p_empresa_id
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_BRANCH',
      'message', 'La sucursal especificada no pertenece a este taller.'
    );
  END IF;

  v_clean_email := lower(trim(p_email));
  v_clean_nombre := trim(p_nombre);
  v_clean_rol := trim(p_rol);
  v_puesto := COALESCE(trim(p_puesto), v_clean_rol);

  IF v_clean_rol ILIKE '%superadmin%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHORIZED_ROLE',
      'message', 'Los inquilinos no tienen permisos para crear ni administrar cuentas SuperAdmin.'
    );
  END IF;

  IF v_clean_rol NOT IN ('Administrador', 'Cajero', 'Vendedor', 'Asesor', 'Mecánico') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_ROLE',
      'message', 'El rol especificado no es válido.'
    );
  END IF;

  IF length(p_password) < 6 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'WEAK_PASSWORD',
      'message', 'La contraseña debe tener al menos 6 caracteres.'
    );
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_clean_email) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'EMAIL_ALREADY_EXISTS',
      'message', 'Ya existe una cuenta registrada con este correo electrónico.'
    );
  END IF;

  v_encrypted_pw := crypt(p_password, gen_salt('bf'));

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, is_super_admin, is_sso_user, is_anonymous,
    created_at, updated_at
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
    v_clean_email, v_encrypted_pw, now(),
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_build_object('nombre', v_clean_nombre, 'full_name', v_clean_nombre, 'rol', v_clean_rol, 'empresa_id', p_empresa_id),
    false, false, false, now(), now()
  );

  INSERT INTO auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(), v_user_id, v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_clean_email, 'email_verified', true),
    'email', NULL, now(), now()
  );

  INSERT INTO public.perfiles (
    id, empresa_id, sucursal_id, nombre, rol, telefono, created_at
  ) VALUES (
    v_user_id, p_empresa_id, p_sucursal_id, v_clean_nombre, v_clean_rol, p_telefono, now()
  )
  ON CONFLICT (id) DO UPDATE SET
    empresa_id = p_empresa_id,
    sucursal_id = p_sucursal_id,
    nombre = v_clean_nombre,
    rol = v_clean_rol,
    telefono = p_telefono;

  INSERT INTO public.empleados (
    empresa_id, sucursal_id, nombre, rol, puesto, telefono, activo, comision_porcentaje, tarifa_hora
  ) VALUES (
    p_empresa_id, p_sucursal_id, v_clean_nombre, v_clean_rol, v_puesto, p_telefono, true,
    CASE WHEN v_clean_rol = 'Mecánico' THEN 25.0 ELSE 0.0 END,
    CASE WHEN v_clean_rol = 'Mecánico' THEN 450.0 ELSE 0.0 END
  )
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_user_id,
    'email', v_clean_email,
    'nombre', v_clean_nombre,
    'rol', v_clean_rol,
    'message', 'Usuario con acceso creado exitosamente.'
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLSTATE, 'message', SQLERRM);
END;
$$;

-- 7. ENDURECER LAS 3 RPCs CON BUG 3VL (NULL) + GROUP BY EN fn_descontar_stock_orden
CREATE OR REPLACE FUNCTION public.fn_ajustar_stock_llanta(
  p_llanta_id uuid,
  p_cantidad_delta integer,
  p_permitir_negativo boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stock_actual INTEGER;
  v_nuevo_stock INTEGER;
  v_marca TEXT;
  v_modelo TEXT;
  v_empresa_id UUID;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  SELECT stock_actual, marca, modelo_llanta, empresa_id
  INTO v_stock_actual, v_marca, v_modelo, v_empresa_id
  FROM public.inventario_llantas_base
  WHERE id = p_llanta_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ITEM_NOT_FOUND', 'message', 'El neumático no existe en el inventario');
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'No tienes permisos para modificar el inventario de esta empresa');
  END IF;

  v_nuevo_stock := v_stock_actual + p_cantidad_delta;

  IF v_nuevo_stock < 0 AND NOT p_permitir_negativo THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INSUFFICIENT_STOCK',
      'stock_actual', v_stock_actual,
      'solicitado', ABS(p_cantidad_delta),
      'marca', v_marca,
      'modelo', v_modelo,
      'message', 'Stock insuficiente para ' || v_marca || ' ' || v_modelo || '. Existencia disponible: ' || v_stock_actual || ', solicitado: ' || ABS(p_cantidad_delta)
    );
  END IF;

  UPDATE public.inventario_llantas_base
  SET stock_actual = v_nuevo_stock
  WHERE id = p_llanta_id;

  RETURN jsonb_build_object(
    'success', true,
    'llanta_id', p_llanta_id,
    'stock_anterior', v_stock_actual,
    'nuevo_stock', v_nuevo_stock,
    'delta', p_cantidad_delta
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_descontar_stock_orden(p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item RECORD;
  v_stock_actual INTEGER;
  v_marca TEXT;
  v_modelo TEXT;
  v_empresa_id UUID;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', true, 'message', 'Sin items para procesar');
  END IF;

  FOR v_item IN
    SELECT
      (elem->>'llanta_id')::UUID AS llanta_id,
      SUM((elem->>'cantidad')::INTEGER) AS cantidad
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'llanta_id')::UUID
    ORDER BY (elem->>'llanta_id')::UUID ASC
  LOOP
    SELECT stock_actual, marca, modelo_llanta, empresa_id
    INTO v_stock_actual, v_marca, v_modelo, v_empresa_id
    FROM public.inventario_llantas_base
    WHERE id = v_item.llanta_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'ITEM_NOT_FOUND', 'llanta_id', v_item.llanta_id, 'message', 'Neumático no encontrado');
    END IF;

    IF COALESCE(auth.role(), '') <> 'service_role'
       AND v_empresa_id IS DISTINCT FROM public.user_empresa_id()
       AND NOT public.is_superadmin() THEN
      RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sin autorización multi-tenant para modificar inventario');
    END IF;

    IF (v_stock_actual - v_item.cantidad) < 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'INSUFFICIENT_STOCK',
        'llanta_id', v_item.llanta_id,
        'stock_actual', v_stock_actual,
        'solicitado', v_item.cantidad,
        'message', 'Existencia insuficiente para ' || v_marca || ' ' || v_modelo || '. Stock: ' || v_stock_actual || ', solicitado: ' || v_item.cantidad
      );
    END IF;
  END LOOP;

  FOR v_item IN
    SELECT
      (elem->>'llanta_id')::UUID AS llanta_id,
      SUM((elem->>'cantidad')::INTEGER) AS cantidad
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'llanta_id')::UUID
  LOOP
    UPDATE public.inventario_llantas_base
    SET stock_actual = stock_actual - v_item.cantidad
    WHERE id = v_item.llanta_id;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'total_items', jsonb_array_length(p_items));
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_actualizar_orden_concurrente(
  p_orden_id uuid,
  p_expected_version integer,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_version INTEGER;
  v_empresa_id UUID;
  v_orden RECORD;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  SELECT version, empresa_id INTO v_current_version, v_empresa_id
  FROM public.ordenes_servicio
  WHERE id = p_orden_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ORDER_NOT_FOUND', 'message', 'La orden de servicio no fue encontrada');
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'No tienes permisos para modificar esta orden');
  END IF;

  IF p_expected_version IS NOT NULL AND v_current_version <> p_expected_version THEN
    RETURN jsonb_build_object(
      'success', false,
      'conflict', true,
      'current_version', v_current_version,
      'expected_version', p_expected_version,
      'message', 'Conflicto de concurrencia: La orden fue modificada recientemente por otro usuario. Se recomienda recargar los datos más recientes.'
    );
  END IF;

  UPDATE public.ordenes_servicio
  SET
    estado = COALESCE(p_payload->>'estado', estado),
    sub_estado = COALESCE(p_payload->>'sub_estado', sub_estado),
    prioridad = COALESCE(p_payload->>'prioridad', prioridad),
    estatus_pago = COALESCE(p_payload->>'estatus_pago', estatus_pago),
    mecanico_id = CASE WHEN p_payload ? 'mecanico_id' THEN (p_payload->>'mecanico_id')::UUID ELSE mecanico_id END,
    asesor_id = CASE WHEN p_payload ? 'asesor_id' THEN (p_payload->>'asesor_id')::UUID ELSE asesor_id END,
    bahia_rampa = COALESCE(p_payload->>'bahia_rampa', bahia_rampa),
    problema_reportado = COALESCE(p_payload->>'problema_reportado', problema_reportado),
    diagnostico_tecnico = COALESCE(p_payload->>'diagnostico_tecnico', diagnostico_tecnico),
    notas_recepcion = COALESCE(p_payload->>'notas_recepcion', notas_recepcion),
    fecha_promesa = CASE WHEN p_payload ? 'fecha_promesa' THEN (p_payload->>'fecha_promesa')::TIMESTAMPTZ ELSE fecha_promesa END
  WHERE id = p_orden_id
  RETURNING * INTO v_orden;

  RETURN jsonb_build_object('success', true, 'nuevo_version', v_orden.version, 'orden', row_to_json(v_orden));
END;
$$;

-- 8. ENDURECER RPCs FINANCIERAS DE CAJA CONTRA IDOR CROSS-TENANT / ANÓNIMO
-- 8A. Eliminar sobrecarga obsoleta de 7 params en fn_registrar_movimiento_caja (PGRST203)
DROP FUNCTION IF EXISTS public.fn_registrar_movimiento_caja(text, text, numeric, text, text, uuid, text);

CREATE OR REPLACE FUNCTION public.fn_registrar_movimiento_caja(
  p_tipo text,
  p_concepto text,
  p_monto numeric,
  p_metodo text DEFAULT 'Efectivo'::text,
  p_responsable text DEFAULT 'Cajero'::text,
  p_sucursal_id uuid DEFAULT NULL::uuid,
  p_idempotency_key text DEFAULT NULL::text,
  p_caja_turno_id uuid DEFAULT NULL::uuid,
  p_caja_fondo_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id UUID;
  v_mov_id UUID;
  v_existing RECORD;
  v_turno_id UUID := p_caja_turno_id;
  v_fondo_id UUID := p_caja_fondo_id;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    SELECT empresa_id INTO v_empresa_id FROM public.sucursales WHERE id = p_sucursal_id LIMIT 1;
  ELSE
    v_empresa_id := public.user_empresa_id();
    IF v_empresa_id IS NULL AND public.is_superadmin() THEN
      SELECT empresa_id INTO v_empresa_id FROM public.sucursales WHERE id = p_sucursal_id LIMIT 1;
    END IF;
  END IF;

  IF v_empresa_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Usuario no autenticado o sin empresa asignada');
  END IF;

  IF p_sucursal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sucursales WHERE id = p_sucursal_id AND empresa_id = v_empresa_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sucursal fuera del alcance del taller');
  END IF;

  IF v_turno_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.caja_turnos WHERE id = v_turno_id AND empresa_id = v_empresa_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Turno fuera del alcance del taller');
  END IF;

  IF v_fondo_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.caja_fondos WHERE id = v_fondo_id AND empresa_id = v_empresa_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Fondo fuera del alcance del taller');
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing
    FROM public.caja_movimientos
    WHERE empresa_id = v_empresa_id AND idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'id', v_existing.id,
        'movimiento_id', v_existing.id,
        'message', 'Movimiento previamente registrado'
      );
    END IF;
  END IF;

  IF v_turno_id IS NULL AND p_sucursal_id IS NOT NULL THEN
    SELECT id INTO v_turno_id
    FROM public.caja_turnos
    WHERE sucursal_id = p_sucursal_id AND empresa_id = v_empresa_id AND estado = 'ABIERTO'
    LIMIT 1;
  END IF;

  IF v_fondo_id IS NULL AND p_sucursal_id IS NOT NULL THEN
    SELECT id INTO v_fondo_id
    FROM public.caja_fondos
    WHERE sucursal_id = p_sucursal_id AND empresa_id = v_empresa_id AND tipo IN ('MOSTRADOR', 'OPERATIVO')
    ORDER BY tipo = 'OPERATIVO' DESC
    LIMIT 1;
  END IF;

  INSERT INTO public.caja_movimientos (
    empresa_id, sucursal_id, tipo, concepto, monto, metodo, responsable,
    idempotency_key, caja_turno_id, caja_fondo_id
  ) VALUES (
    v_empresa_id, p_sucursal_id, p_tipo, p_concepto, p_monto, p_metodo, p_responsable,
    p_idempotency_key, v_turno_id, v_fondo_id
  ) RETURNING id INTO v_mov_id;

  IF p_metodo = 'Efectivo' AND v_fondo_id IS NOT NULL THEN
    IF p_tipo IN ('EGRESO', 'Gasto / Insumos', 'Pago Proveedor', 'Retiro de Efectivo', 'Retiro Administrativo') THEN
      UPDATE public.caja_fondos
      SET saldo_actual = saldo_actual - p_monto, updated_at = now()
      WHERE id = v_fondo_id AND empresa_id = v_empresa_id;
    ELSIF p_tipo IN ('INGRESO', 'Ingreso Extra', 'Fondo Inicial', 'Reposición de Fondo') THEN
      UPDATE public.caja_fondos
      SET saldo_actual = saldo_actual + p_monto, updated_at = now()
      WHERE id = v_fondo_id AND empresa_id = v_empresa_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_mov_id,
    'movimiento_id', v_mov_id,
    'turno_id', v_turno_id,
    'fondo_id', v_fondo_id
  );
END;
$$;

-- 8B. fn_abrir_turno_caja (anti-IDOR + SET search_path)
CREATE OR REPLACE FUNCTION public.fn_abrir_turno_caja(
  p_empresa_id uuid,
  p_sucursal_id uuid,
  p_usuario_id uuid,
  p_monto_fondo1 numeric,
  p_monto_fondo2 numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turno_existente UUID;
  v_nuevo_turno_id UUID;
  v_fondo1_id UUID;
  v_fondo2_id UUID;
  v_real_user_id UUID;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL OR (p_empresa_id IS DISTINCT FROM public.user_empresa_id() AND NOT public.is_superadmin()) THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Sin permisos para abrir turno en este taller.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sucursales WHERE id = p_sucursal_id AND empresa_id = p_empresa_id) THEN
    RAISE EXCEPTION 'La sucursal no pertenece a este taller.' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_turno_existente
  FROM public.caja_turnos
  WHERE sucursal_id = p_sucursal_id AND estado = 'ABIERTO'
  LIMIT 1;

  IF v_turno_existente IS NOT NULL THEN
    RAISE EXCEPTION 'Ya existe un turno abierto en esta sucursal (ID: %)', v_turno_existente;
  END IF;

  v_real_user_id := p_usuario_id;
  IF v_real_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.perfiles WHERE id = v_real_user_id) THEN
    IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid()) THEN
      v_real_user_id := auth.uid();
    ELSE
      SELECT id INTO v_real_user_id FROM public.perfiles WHERE empresa_id = p_empresa_id LIMIT 1;
    END IF;
  ELSIF v_real_user_id IS NULL AND auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid()) THEN
    v_real_user_id := auth.uid();
  END IF;

  SELECT id INTO v_fondo1_id
  FROM public.caja_fondos
  WHERE sucursal_id = p_sucursal_id AND empresa_id = p_empresa_id AND tipo = 'OPERATIVO' AND activo = true
  LIMIT 1;

  IF v_fondo1_id IS NULL THEN
    INSERT INTO public.caja_fondos (empresa_id, sucursal_id, nombre, tipo, saldo_actual)
    VALUES (p_empresa_id, p_sucursal_id, 'Fondo 1: Operativo Mostrador', 'OPERATIVO', p_monto_fondo1)
    RETURNING id INTO v_fondo1_id;
  ELSE
    UPDATE public.caja_fondos SET saldo_actual = p_monto_fondo1, updated_at = now() WHERE id = v_fondo1_id;
  END IF;

  SELECT id INTO v_fondo2_id
  FROM public.caja_fondos
  WHERE sucursal_id = p_sucursal_id AND empresa_id = p_empresa_id AND tipo = 'RESERVA' AND activo = true
  LIMIT 1;

  IF v_fondo2_id IS NULL THEN
    INSERT INTO public.caja_fondos (empresa_id, sucursal_id, nombre, tipo, saldo_actual)
    VALUES (p_empresa_id, p_sucursal_id, 'Fondo 2: Reserva Taller', 'RESERVA', p_monto_fondo2)
    RETURNING id INTO v_fondo2_id;
  ELSE
    UPDATE public.caja_fondos SET saldo_actual = p_monto_fondo2, updated_at = now() WHERE id = v_fondo2_id;
  END IF;

  INSERT INTO public.caja_turnos (
    empresa_id, sucursal_id, usuario_apertura_id, fecha_apertura, estado,
    monto_apertura_fondo1, monto_apertura_fondo2
  ) VALUES (
    p_empresa_id, p_sucursal_id, v_real_user_id, now(), 'ABIERTO',
    p_monto_fondo1, p_monto_fondo2
  ) RETURNING id INTO v_nuevo_turno_id;

  INSERT INTO public.caja_movimientos (
    empresa_id, sucursal_id, tipo, concepto, monto, metodo,
    caja_turno_id, caja_fondo_id, idempotency_key
  ) VALUES (
    p_empresa_id, p_sucursal_id, 'Fondo Inicial', 'Apertura de turno - Fondo 1 Operativo',
    p_monto_fondo1, 'Efectivo', v_nuevo_turno_id, v_fondo1_id,
    'apertura-turno-' || v_nuevo_turno_id || '-f1'
  );

  RETURN jsonb_build_object(
    'success', true,
    'turno_id', v_nuevo_turno_id,
    'fondo1_id', v_fondo1_id,
    'fondo2_id', v_fondo2_id,
    'monto_f1', p_monto_fondo1,
    'monto_f2', p_monto_fondo2
  );
END;
$$;

-- 8C. fn_traspaso_entre_fondos (anti-IDOR ambos fondos + lock ordenado + SET search_path)
CREATE OR REPLACE FUNCTION public.fn_traspaso_entre_fondos(
  p_turno_id uuid,
  p_fondo_origen_id uuid,
  p_fondo_destino_id uuid,
  p_monto numeric,
  p_concepto text,
  p_usuario_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id UUID;
  v_sucursal_id UUID;
  v_dest_empresa_id UUID;
  v_dest_sucursal_id UUID;
  v_saldo_origen NUMERIC;
  v_traspaso_id UUID;
  v_real_user_id UUID;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sesión requerida.' USING ERRCODE = '42501';
  END IF;

  IF p_monto <= 0 THEN
    RAISE EXCEPTION 'El monto del traspaso debe ser mayor a 0';
  END IF;

  IF p_fondo_origen_id = p_fondo_destino_id THEN
    RAISE EXCEPTION 'El fondo de origen y destino no pueden ser el mismo';
  END IF;

  -- Lock ordenado para evitar deadlocks F1 <-> F2
  PERFORM id FROM public.caja_fondos
  WHERE id IN (p_fondo_origen_id, p_fondo_destino_id)
  ORDER BY id ASC
  FOR UPDATE;

  SELECT empresa_id, sucursal_id, saldo_actual
  INTO v_empresa_id, v_sucursal_id, v_saldo_origen
  FROM public.caja_fondos
  WHERE id = p_fondo_origen_id;

  SELECT empresa_id, sucursal_id
  INTO v_dest_empresa_id, v_dest_sucursal_id
  FROM public.caja_fondos
  WHERE id = p_fondo_destino_id;

  IF v_empresa_id IS NULL OR v_dest_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Fondo de origen o destino no encontrado';
  END IF;

  IF v_empresa_id <> v_dest_empresa_id OR v_sucursal_id IS DISTINCT FROM v_dest_sucursal_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Ambos fondos deben pertenecer al mismo taller y sucursal.' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sin permisos para operar fondos de este taller.' USING ERRCODE = '42501';
  END IF;

  IF p_turno_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.caja_turnos
    WHERE id = p_turno_id AND empresa_id = v_empresa_id AND estado = 'ABIERTO'
  ) THEN
    RAISE EXCEPTION 'El turno de caja no está abierto o no pertenece a este taller.';
  END IF;

  IF v_saldo_origen < p_monto THEN
    RAISE EXCEPTION 'Saldo insuficiente en el fondo origen (Disponible: %, Solicitado: %)', v_saldo_origen, p_monto;
  END IF;

  v_real_user_id := p_usuario_id;
  IF v_real_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.perfiles WHERE id = v_real_user_id) THEN
    IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid()) THEN
      v_real_user_id := auth.uid();
    ELSE
      SELECT id INTO v_real_user_id FROM public.perfiles WHERE empresa_id = v_empresa_id LIMIT 1;
    END IF;
  ELSIF v_real_user_id IS NULL AND auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid()) THEN
    v_real_user_id := auth.uid();
  END IF;

  UPDATE public.caja_fondos SET saldo_actual = saldo_actual - p_monto, updated_at = now() WHERE id = p_fondo_origen_id;
  UPDATE public.caja_fondos SET saldo_actual = saldo_actual + p_monto, updated_at = now() WHERE id = p_fondo_destino_id;

  INSERT INTO public.caja_traspasos_fondos (
    empresa_id, sucursal_id, turno_id, fondo_origen_id, fondo_destino_id, monto, concepto, usuario_id
  ) VALUES (
    v_empresa_id, v_sucursal_id, p_turno_id, p_fondo_origen_id, p_fondo_destino_id, p_monto, p_concepto, v_real_user_id
  ) RETURNING id INTO v_traspaso_id;

  INSERT INTO public.caja_movimientos (
    empresa_id, sucursal_id, tipo, concepto, monto, metodo, caja_turno_id, caja_fondo_id, idempotency_key
  ) VALUES (
    v_empresa_id, v_sucursal_id, 'Traspaso Salida', 'Traspaso enviado: ' || p_concepto, p_monto, 'Efectivo', p_turno_id, p_fondo_origen_id, 'traspaso-out-' || v_traspaso_id
  ), (
    v_empresa_id, v_sucursal_id, 'Traspaso Entrada', 'Traspaso recibido: ' || p_concepto, p_monto, 'Efectivo', p_turno_id, p_fondo_destino_id, 'traspaso-in-' || v_traspaso_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'traspaso_id', v_traspaso_id,
    'monto', p_monto,
    'saldo_origen_restante', v_saldo_origen - p_monto
  );
END;
$$;

-- 8D. fn_cerrar_turno_caja (anti-IDOR + SET search_path + F2 gastos + solo Efectivo + usuario defensivo)
CREATE OR REPLACE FUNCTION public.fn_cerrar_turno_caja(
  p_turno_id uuid,
  p_usuario_cierre_id uuid,
  p_declarado_f1 numeric,
  p_declarado_f2 numeric,
  p_denominaciones_f1 jsonb,
  p_denominaciones_f2 jsonb,
  p_justificacion text,
  p_monto_remesa numeric,
  p_monto_fondo_siguiente numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turno RECORD;
  v_fondo1_id UUID;
  v_fondo2_id UUID;
  v_real_user_cierre_id UUID;
  v_entradas_pos_f1 NUMERIC := 0;
  v_entradas_extras_f1 NUMERIC := 0;
  v_salidas_f1 NUMERIC := 0;
  v_entradas_extras_f2 NUMERIC := 0;
  v_salidas_f2 NUMERIC := 0;
  v_traspasos_in_f1 NUMERIC := 0;
  v_traspasos_out_f1 NUMERIC := 0;
  v_traspasos_in_f2 NUMERIC := 0;
  v_traspasos_out_f2 NUMERIC := 0;
  v_teorico_f1 NUMERIC := 0;
  v_teorico_f2 NUMERIC := 0;
  v_diferencia_f1 NUMERIC := 0;
  v_diferencia_f2 NUMERIC := 0;
  v_ventas_tpv NUMERIC := 0;
  v_ventas_spei NUMERIC := 0;
  v_ventas_bnpl NUMERIC := 0;
  v_conteo_transacciones INT := 0;
  v_snapshot JSONB;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sesión requerida.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_turno
  FROM public.caja_turnos
  WHERE id = p_turno_id
  FOR UPDATE;

  IF v_turno IS NULL THEN
    RAISE EXCEPTION 'El turno no existe';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_turno.empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: No tienes permisos para cerrar turnos de este taller.' USING ERRCODE = '42501';
  END IF;

  IF v_turno.estado != 'ABIERTO' THEN
    RAISE EXCEPTION 'El turno ya ha sido cerrado o auditado previamente';
  END IF;

  v_real_user_cierre_id := p_usuario_cierre_id;
  IF v_real_user_cierre_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.perfiles WHERE id = v_real_user_cierre_id) THEN
    IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid()) THEN
      v_real_user_cierre_id := auth.uid();
    ELSE
      v_real_user_cierre_id := v_turno.usuario_apertura_id;
    END IF;
  END IF;

  SELECT id INTO v_fondo1_id FROM public.caja_fondos WHERE sucursal_id = v_turno.sucursal_id AND tipo IN ('OPERATIVO', 'MOSTRADOR') LIMIT 1;
  SELECT id INTO v_fondo2_id FROM public.caja_fondos WHERE sucursal_id = v_turno.sucursal_id AND tipo = 'RESERVA' LIMIT 1;

  UPDATE public.pagos_orden
  SET caja_turno_id = p_turno_id
  WHERE caja_turno_id IS NULL
    AND sucursal_id = v_turno.sucursal_id
    AND empresa_id = v_turno.empresa_id
    AND fecha_pago >= v_turno.fecha_apertura
    AND fecha_pago <= now()
    AND deleted_at IS NULL;

  UPDATE public.caja_movimientos
  SET caja_turno_id = p_turno_id
  WHERE caja_turno_id IS NULL
    AND sucursal_id = v_turno.sucursal_id
    AND empresa_id = v_turno.empresa_id
    AND created_at >= v_turno.fecha_apertura
    AND created_at <= now();

  SELECT COALESCE(SUM(monto_total), 0) INTO v_entradas_pos_f1
  FROM public.pagos_orden
  WHERE caja_turno_id = p_turno_id
    AND proveedor_pago = 'Efectivo'
    AND (caja_fondo_id = v_fondo1_id OR caja_fondo_id IS NULL)
    AND estatus IN ('Aprobado', 'COMPLETADO')
    AND deleted_at IS NULL;

  SELECT
    COALESCE(SUM(CASE WHEN proveedor_pago IN ('Tarjeta', 'Terminal', 'TPV', 'Mercado Pago', 'Stripe') THEN monto_total ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN proveedor_pago IN ('Transferencia', 'SPEI') THEN monto_total ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN proveedor_pago IN ('KueskiPay', 'Atrato') THEN monto_total ELSE 0 END), 0),
    COUNT(*)
  INTO v_ventas_tpv, v_ventas_spei, v_ventas_bnpl, v_conteo_transacciones
  FROM public.pagos_orden
  WHERE caja_turno_id = p_turno_id
    AND estatus IN ('Aprobado', 'COMPLETADO')
    AND deleted_at IS NULL;

  -- Solo movimientos en Efectivo afectan el efectivo físico en gaveta F1/F2
  SELECT COALESCE(SUM(monto), 0) INTO v_salidas_f1
  FROM public.caja_movimientos
  WHERE caja_turno_id = p_turno_id
    AND tipo IN ('Gasto / Insumos', 'Pago Proveedor', 'Retiro de Efectivo', 'Retiro Administrativo', 'EGRESO')
    AND (metodo IS NULL OR metodo = 'Efectivo')
    AND (caja_fondo_id = v_fondo1_id OR caja_fondo_id IS NULL);

  SELECT COALESCE(SUM(monto), 0) INTO v_entradas_extras_f1
  FROM public.caja_movimientos
  WHERE caja_turno_id = p_turno_id
    AND tipo IN ('Ingreso Extra', 'Reposición de Fondo', 'INGRESO')
    AND (metodo IS NULL OR metodo = 'Efectivo')
    AND (caja_fondo_id = v_fondo1_id OR caja_fondo_id IS NULL);

  SELECT COALESCE(SUM(monto), 0) INTO v_salidas_f2
  FROM public.caja_movimientos
  WHERE caja_turno_id = p_turno_id
    AND tipo IN ('Gasto / Insumos', 'Pago Proveedor', 'Retiro de Efectivo', 'Retiro Administrativo', 'EGRESO')
    AND (metodo IS NULL OR metodo = 'Efectivo')
    AND caja_fondo_id = v_fondo2_id;

  SELECT COALESCE(SUM(monto), 0) INTO v_entradas_extras_f2
  FROM public.caja_movimientos
  WHERE caja_turno_id = p_turno_id
    AND tipo IN ('Ingreso Extra', 'Reposición de Fondo', 'INGRESO')
    AND (metodo IS NULL OR metodo = 'Efectivo')
    AND caja_fondo_id = v_fondo2_id;

  SELECT COALESCE(SUM(monto), 0) INTO v_traspasos_in_f1 FROM public.caja_traspasos_fondos WHERE turno_id = p_turno_id AND fondo_destino_id = v_fondo1_id;
  SELECT COALESCE(SUM(monto), 0) INTO v_traspasos_out_f1 FROM public.caja_traspasos_fondos WHERE turno_id = p_turno_id AND fondo_origen_id = v_fondo1_id;
  SELECT COALESCE(SUM(monto), 0) INTO v_traspasos_in_f2 FROM public.caja_traspasos_fondos WHERE turno_id = p_turno_id AND fondo_destino_id = v_fondo2_id;
  SELECT COALESCE(SUM(monto), 0) INTO v_traspasos_out_f2 FROM public.caja_traspasos_fondos WHERE turno_id = p_turno_id AND fondo_origen_id = v_fondo2_id;

  v_teorico_f1 := v_turno.monto_apertura_fondo1 + v_entradas_pos_f1 + v_entradas_extras_f1 - v_salidas_f1 + v_traspasos_in_f1 - v_traspasos_out_f1;
  v_teorico_f2 := v_turno.monto_apertura_fondo2 + v_entradas_extras_f2 - v_salidas_f2 + v_traspasos_in_f2 - v_traspasos_out_f2;
  v_diferencia_f1 := p_declarado_f1 - v_teorico_f1;
  v_diferencia_f2 := p_declarado_f2 - v_teorico_f2;

  v_snapshot := jsonb_build_object(
    'fecha_cierre', now(),
    'usuario_cierre_id', v_real_user_cierre_id,
    'teorico_f1', v_teorico_f1, 'declarado_f1', p_declarado_f1, 'diferencia_f1', v_diferencia_f1,
    'teorico_f2', v_teorico_f2, 'declarado_f2', p_declarado_f2, 'diferencia_f2', v_diferencia_f2,
    'entradas_pos_f1', v_entradas_pos_f1, 'entradas_extras_f1', v_entradas_extras_f1, 'salidas_f1', v_salidas_f1,
    'entradas_extras_f2', v_entradas_extras_f2, 'salidas_f2', v_salidas_f2,
    'traspasos_in_f1', v_traspasos_in_f1, 'traspasos_out_f1', v_traspasos_out_f1,
    'traspasos_in_f2', v_traspasos_in_f2, 'traspasos_out_f2', v_traspasos_out_f2,
    'ventas_tpv', v_ventas_tpv, 'ventas_spei', v_ventas_spei, 'ventas_bnpl', v_ventas_bnpl,
    'total_recaudado_turno', (v_entradas_pos_f1 + v_ventas_tpv + v_ventas_spei + v_ventas_bnpl),
    'conteo_transacciones', v_conteo_transacciones,
    'remesa_retirada', p_monto_remesa,
    'fondo_siguiente_f1', p_monto_fondo_siguiente,
    'justificacion_descuadre', p_justificacion,
    'denominaciones_f1', p_denominaciones_f1,
    'denominaciones_f2', p_denominaciones_f2
  );

  UPDATE public.caja_turnos
  SET
    estado = 'CERRADO',
    usuario_cierre_id = v_real_user_cierre_id,
    fecha_cierre = now(),
    monto_cierre_declarado_f1 = p_declarado_f1,
    monto_cierre_declarado_f2 = p_declarado_f2,
    monto_cierre_teorico_f1 = v_teorico_f1,
    monto_cierre_teorico_f2 = v_teorico_f2,
    diferencia_f1 = v_diferencia_f1,
    diferencia_f2 = v_diferencia_f2,
    justificacion_descuadre = p_justificacion,
    monto_remesa_retirada = p_monto_remesa,
    monto_fondo_siguiente_f1 = p_monto_fondo_siguiente,
    snapshot_resumen = v_snapshot
  WHERE id = p_turno_id;

  IF p_denominaciones_f1 IS NOT NULL AND v_fondo1_id IS NOT NULL THEN
    INSERT INTO public.caja_arqueos_denominaciones (
      turno_id, fondo_id, b1000, b500, b200, b100, b50, b20, m20, m10, m5, m2, m1, centavos, total_calculado
    ) VALUES (
      p_turno_id, v_fondo1_id,
      COALESCE((p_denominaciones_f1->>'b1000')::int, 0), COALESCE((p_denominaciones_f1->>'b500')::int, 0),
      COALESCE((p_denominaciones_f1->>'b200')::int, 0), COALESCE((p_denominaciones_f1->>'b100')::int, 0),
      COALESCE((p_denominaciones_f1->>'b50')::int, 0), COALESCE((p_denominaciones_f1->>'b20')::int, 0),
      COALESCE((p_denominaciones_f1->>'m20')::int, 0), COALESCE((p_denominaciones_f1->>'m10')::int, 0),
      COALESCE((p_denominaciones_f1->>'m5')::int, 0), COALESCE((p_denominaciones_f1->>'m2')::int, 0),
      COALESCE((p_denominaciones_f1->>'m1')::int, 0), COALESCE((p_denominaciones_f1->>'centavos')::numeric, 0),
      p_declarado_f1
    );
  END IF;

  IF p_denominaciones_f2 IS NOT NULL AND v_fondo2_id IS NOT NULL THEN
    INSERT INTO public.caja_arqueos_denominaciones (
      turno_id, fondo_id, b1000, b500, b200, b100, b50, b20, m20, m10, m5, m2, m1, centavos, total_calculado
    ) VALUES (
      p_turno_id, v_fondo2_id,
      COALESCE((p_denominaciones_f2->>'b1000')::int, 0), COALESCE((p_denominaciones_f2->>'b500')::int, 0),
      COALESCE((p_denominaciones_f2->>'b200')::int, 0), COALESCE((p_denominaciones_f2->>'b100')::int, 0),
      COALESCE((p_denominaciones_f2->>'b50')::int, 0), COALESCE((p_denominaciones_f2->>'b20')::int, 0),
      COALESCE((p_denominaciones_f2->>'m20')::int, 0), COALESCE((p_denominaciones_f2->>'m10')::int, 0),
      COALESCE((p_denominaciones_f2->>'m5')::int, 0), COALESCE((p_denominaciones_f2->>'m2')::int, 0),
      COALESCE((p_denominaciones_f2->>'m1')::int, 0), COALESCE((p_denominaciones_f2->>'centavos')::numeric, 0),
      p_declarado_f2
    );
  END IF;

  IF v_fondo1_id IS NOT NULL THEN
    UPDATE public.caja_fondos SET saldo_actual = p_monto_fondo_siguiente, updated_at = now() WHERE id = v_fondo1_id;
  END IF;
  IF v_fondo2_id IS NOT NULL THEN
    UPDATE public.caja_fondos SET saldo_actual = p_declarado_f2, updated_at = now() WHERE id = v_fondo2_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'turno_id', p_turno_id,
    'teorico_f1', v_teorico_f1, 'declarado_f1', p_declarado_f1, 'diferencia_f1', v_diferencia_f1,
    'teorico_f2', v_teorico_f2, 'declarado_f2', p_declarado_f2, 'diferencia_f2', v_diferencia_f2,
    'remesa', p_monto_remesa, 'fondo_siguiente', p_monto_fondo_siguiente, 'snapshot', v_snapshot
  );
END;
$$;

-- 8E. fn_resumen_corte_diario_auditoria (anti-IDOR + SET search_path + OPERATIVO + excluir CANCELADO)
CREATE OR REPLACE FUNCTION public.fn_resumen_corte_diario_auditoria(p_turno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turno RECORD;
  v_efectivo JSONB;
  v_bancos JSONB;
  v_tarjetas JSONB;
  v_proveedores JSONB;
  v_fiscal JSONB;
  v_kpis JSONB;
  v_total_ventas_brutas NUMERIC := 0;
  v_total_comisiones NUMERIC := 0;
  v_total_ventas_netas NUMERIC := 0;
  v_total_costos NUMERIC := 0;
  v_ganancia_neta NUMERIC := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED');
  END IF;

  SELECT * INTO v_turno FROM public.caja_turnos WHERE id = p_turno_id;
  IF v_turno.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'TURNO_NOT_FOUND');
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_turno.empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED');
  END IF;

  SELECT jsonb_build_object(
    'apertura_declarada', v_turno.monto_apertura_fondo1,
    'entradas_ventas', COALESCE((
      SELECT SUM(monto_total) FROM public.pagos_orden
      WHERE caja_turno_id = p_turno_id
        AND proveedor_pago = 'Efectivo'
        AND estatus IN ('Aprobado', 'COMPLETADO')
        AND deleted_at IS NULL
    ), 0),
    'salidas_gastos', COALESCE((
      SELECT SUM(monto) FROM public.caja_movimientos
      WHERE caja_turno_id = p_turno_id
        AND tipo IN ('EGRESO', 'Gasto / Insumos', 'Pago Proveedor', 'Retiro de Efectivo', 'Retiro Administrativo')
        AND (metodo IS NULL OR metodo = 'Efectivo')
        AND (caja_fondo_id = (SELECT id FROM public.caja_fondos WHERE sucursal_id = v_turno.sucursal_id AND tipo IN ('OPERATIVO', 'MOSTRADOR') LIMIT 1) OR caja_fondo_id IS NULL)
    ), 0),
    'saldo_teorico', COALESCE(v_turno.monto_cierre_teorico_f1, 0),
    'cierre_declarado', v_turno.monto_cierre_declarado_f1,
    'diferencia', v_turno.diferencia_f1,
    'remesa_retirada', v_turno.monto_remesa_retirada,
    'fondo_siguiente', v_turno.monto_fondo_siguiente_f1,
    'justificacion_descuadre', v_turno.justificacion_descuadre
  ) INTO v_efectivo;

  SELECT COALESCE(jsonb_agg(row_to_json(b)::jsonb), '[]'::jsonb) INTO v_bancos
  FROM (
    SELECT
      cb.id as cuenta_id, cb.banco, cb.alias, cb.es_fiscal,
      COALESCE(SUM(po.monto_total), 0) as total, COUNT(po.id) as conteo
    FROM public.cuentas_bancarias cb
    LEFT JOIN public.pagos_orden po
      ON (po.cuenta_bancaria_id = cb.id OR (po.cuenta_bancaria_id IS NULL AND cb.id = (SELECT id FROM public.cuentas_bancarias WHERE empresa_id = v_turno.empresa_id AND activo = true ORDER BY es_fiscal DESC, created_at ASC LIMIT 1)))
     AND po.caja_turno_id = p_turno_id
     AND po.estatus IN ('Aprobado', 'COMPLETADO')
     AND po.deleted_at IS NULL
     AND po.proveedor_pago IN ('Transferencia', 'SPEI')
    WHERE cb.empresa_id = v_turno.empresa_id
      AND (cb.sucursal_id IS NULL OR cb.sucursal_id = v_turno.sucursal_id)
      AND cb.activo = true
    GROUP BY cb.id, cb.banco, cb.alias, cb.es_fiscal
  ) b;

  SELECT jsonb_build_object(
    'total_bruto', COALESCE(SUM(monto_total), 0),
    'total_comisiones', COALESCE(SUM(comision_monto), 0),
    'total_neto', COALESCE(SUM(COALESCE(monto_neto, monto_total - comision_monto)), 0),
    'conteo', COUNT(*),
    'desglose', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('metodo', metodo_detalle, 'plazo_msi', plazo_msi, 'bruto', bruto, 'comision', comision, 'neto', neto, 'conteo', conteo))
      FROM (
        SELECT metodo_detalle, plazo_msi, SUM(monto_total) as bruto, SUM(comision_monto) as comision,
               SUM(COALESCE(monto_neto, monto_total - comision_monto)) as neto, COUNT(*) as conteo
        FROM public.pagos_orden
        WHERE caja_turno_id = p_turno_id
          AND proveedor_pago IN ('Tarjeta', 'Terminal', 'TPV', 'Mercado Pago', 'Stripe')
          AND estatus IN ('Aprobado', 'COMPLETADO')
          AND deleted_at IS NULL
        GROUP BY metodo_detalle, plazo_msi
      ) desg
    ), '[]'::jsonb)
  ) INTO v_tarjetas
  FROM public.pagos_orden
  WHERE caja_turno_id = p_turno_id
    AND proveedor_pago IN ('Tarjeta', 'Terminal', 'TPV', 'Mercado Pago', 'Stripe')
    AND estatus IN ('Aprobado', 'COMPLETADO')
    AND deleted_at IS NULL;

  SELECT jsonb_build_object(
    'total_pagado_caja_chica', COALESCE((
      SELECT SUM(monto_costo) FROM public.compras_proveedores
      WHERE caja_turno_id = p_turno_id AND fuente_pago = 'CAJA_CHICA' AND estatus_pago <> 'CANCELADO'
    ), 0),
    'total_credito_nuevo', COALESCE((
      SELECT SUM(monto_costo) FROM public.compras_proveedores
      WHERE caja_turno_id = p_turno_id AND fuente_pago = 'CREDITO_PENDIENTE' AND estatus_pago <> 'CANCELADO'
    ), 0),
    'total_abonos_credito', COALESCE((
      SELECT SUM(monto) FROM public.proveedores_abonos WHERE caja_turno_id = p_turno_id
    ), 0),
    'compras', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', cp.id, 'proveedor', p.nombre_comercial, 'folio', cp.folio_ticket_nota,
        'descripcion', cp.descripcion, 'costo', cp.monto_costo, 'fuente_pago', cp.fuente_pago,
        'estatus_pago', cp.estatus_pago, 'evidencia_url', cp.evidencia_url, 'estatus_garantia', cp.estatus_garantia
      ))
      FROM public.compras_proveedores cp
      JOIN public.proveedores p ON p.id = cp.proveedor_id
      WHERE cp.caja_turno_id = p_turno_id AND cp.estatus_pago <> 'CANCELADO'
    ), '[]'::jsonb)
  ) INTO v_proveedores;

  SELECT
    COALESCE(SUM(monto_total), 0),
    COALESCE(SUM(comision_monto), 0),
    COALESCE(SUM(COALESCE(monto_neto, monto_total - comision_monto)), 0)
  INTO v_total_ventas_brutas, v_total_comisiones, v_total_ventas_netas
  FROM public.pagos_orden
  WHERE caja_turno_id = p_turno_id AND estatus IN ('Aprobado', 'COMPLETADO') AND deleted_at IS NULL;

  SELECT COALESCE(SUM(monto_costo), 0) INTO v_total_costos
  FROM public.compras_proveedores
  WHERE caja_turno_id = p_turno_id AND estatus_pago <> 'CANCELADO';

  v_ganancia_neta := v_total_ventas_netas - v_total_costos;

  v_kpis := jsonb_build_object(
    'ventas_brutas', v_total_ventas_brutas,
    'comisiones_pasarelas', v_total_comisiones,
    'ventas_netas', v_total_ventas_netas,
    'costos_refacciones_compras', v_total_costos,
    'ganancia_bruta_taller', v_ganancia_neta,
    'margen_promedio_pct', CASE WHEN v_total_ventas_netas > 0 THEN ROUND((v_ganancia_neta / v_total_ventas_netas) * 100, 2) ELSE 0 END
  );

  SELECT jsonb_build_object(
    'ventas_brutas', v_total_ventas_brutas,
    'comisiones_retenidas', v_total_comisiones,
    'costos_refacciones', v_total_costos,
    'ganancia_neta_total', v_ganancia_neta,
    'ganancia_fiscal', COALESCE((
      SELECT SUM(monto_total) FROM public.pagos_orden po
      LEFT JOIN public.cuentas_bancarias cb ON cb.id = po.cuenta_bancaria_id
      WHERE po.caja_turno_id = p_turno_id AND (cb.es_fiscal = true OR (po.cuenta_bancaria_id IS NULL AND po.proveedor_pago IN ('Transferencia', 'SPEI')))
        AND po.estatus IN ('Aprobado', 'COMPLETADO') AND po.deleted_at IS NULL
    ), 0),
    'ganancia_despues_de_fiscal', COALESCE((
      SELECT SUM(monto_total) FROM public.pagos_orden po
      LEFT JOIN public.cuentas_bancarias cb ON cb.id = po.cuenta_bancaria_id
      WHERE po.caja_turno_id = p_turno_id
        AND (cb.es_fiscal IS FALSE OR po.proveedor_pago = 'Efectivo')
        AND po.estatus IN ('Aprobado', 'COMPLETADO') AND po.deleted_at IS NULL
    ), 0),
    'total_fiscal_facturado', COALESCE((
      SELECT SUM(monto_total) FROM public.pagos_orden po
      LEFT JOIN public.cuentas_bancarias cb ON cb.id = po.cuenta_bancaria_id
      WHERE po.caja_turno_id = p_turno_id AND (cb.es_fiscal = true OR (po.cuenta_bancaria_id IS NULL AND po.proveedor_pago IN ('Transferencia', 'SPEI')))
        AND po.estatus IN ('Aprobado', 'COMPLETADO') AND po.deleted_at IS NULL
    ), 0),
    'total_no_fiscal_operativo', COALESCE((
      SELECT SUM(monto_total) FROM public.pagos_orden po
      LEFT JOIN public.cuentas_bancarias cb ON cb.id = po.cuenta_bancaria_id
      WHERE po.caja_turno_id = p_turno_id
        AND (cb.es_fiscal IS FALSE OR po.proveedor_pago = 'Efectivo')
        AND po.estatus IN ('Aprobado', 'COMPLETADO') AND po.deleted_at IS NULL
    ), 0)
  ) INTO v_fiscal;

  RETURN jsonb_build_object(
    'success', true,
    'turno_id', p_turno_id,
    'estado', v_turno.estado,
    'fecha_apertura', v_turno.fecha_apertura,
    'fecha_cierre', v_turno.fecha_cierre,
    'efectivo', v_efectivo,
    'bancos', v_bancos,
    'tarjetas', v_tarjetas,
    'proveedores', v_proveedores,
    'fiscal', v_fiscal,
    'kpis', v_kpis
  );
END;
$$;

-- 8F. fn_registrar_pagos_orden_multi (anti-IDOR + FOR UPDATE + cantidad + excluir Rechazado/es_cortesia + comisiones TPV/MSI)
CREATE OR REPLACE FUNCTION public.fn_registrar_pagos_orden_multi(
  p_orden_id uuid,
  p_pagos jsonb,
  p_sucursal_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id UUID;
  v_sucursal_id UUID;
  v_cot_id UUID;
  v_estado TEXT;
  v_descuento_efectivo NUMERIC := 0;
  v_pago RECORD;
  v_prov TEXT;
  v_det TEXT;
  v_ref TEXT;
  v_cuenta_bancaria_id UUID;
  v_caja_fondo_id UUID;
  v_fondo_operativo_id UUID;
  v_active_turno_id UUID;
  v_nuevo_pagado NUMERIC := 0;
  v_total_orden NUMERIC := 0;
  v_serv_total NUMERIC := 0;
  v_ref_total NUMERIC := 0;
  v_cot_total NUMERIC := 0;
  v_nuevo_estatus TEXT;
  v_pagos_count INT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sesión requerida');
  END IF;

  SELECT empresa_id, sucursal_id, cotizacion_id, estado, COALESCE(descuento_efectivo_monto, 0)
  INTO v_empresa_id, v_sucursal_id, v_cot_id, v_estado, v_descuento_efectivo
  FROM public.ordenes_servicio
  WHERE id = p_orden_id
  FOR UPDATE;

  IF v_empresa_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'ORDER_NOT_FOUND', 'message', 'Orden de servicio no encontrada');
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_empresa_id IS DISTINCT FROM public.user_empresa_id()
     AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'No tienes permisos para cobrar esta orden');
  END IF;

  IF v_estado IN ('Cancelado', 'Cancelada') THEN
    RETURN jsonb_build_object('success', false, 'error', 'ORDER_CANCELED', 'message', 'No se puede registrar un cobro en una orden cancelada');
  END IF;

  IF p_sucursal_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.sucursales WHERE id = p_sucursal_id AND empresa_id = v_empresa_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Sucursal inválida');
    END IF;
    v_sucursal_id := p_sucursal_id;
  END IF;

  IF p_pagos IS NULL OR jsonb_array_length(p_pagos) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'NO_PAYMENTS', 'message', 'Sin pagos para registrar');
  END IF;

  SELECT id INTO v_active_turno_id
  FROM public.caja_turnos
  WHERE sucursal_id = v_sucursal_id AND empresa_id = v_empresa_id AND estado = 'ABIERTO'
  LIMIT 1;

  SELECT id INTO v_fondo_operativo_id
  FROM public.caja_fondos
  WHERE sucursal_id = v_sucursal_id AND empresa_id = v_empresa_id AND tipo IN ('OPERATIVO', 'MOSTRADOR')
  ORDER BY tipo = 'OPERATIVO' DESC
  LIMIT 1;

  FOR v_pago IN
    SELECT
      COALESCE(NULLIF(elem->>'metodo', ''), NULLIF(elem->>'proveedor_pago', ''), 'Efectivo') AS metodo,
      NULLIF(elem->>'proveedor_pago', '') AS proveedor_pago,
      COALESCE((elem->>'monto_total')::NUMERIC, (elem->>'monto')::NUMERIC, 0) AS monto,
      NULLIF(BTRIM(elem->>'referencia'), '') AS referencia,
      COALESCE(NULLIF(BTRIM(elem->>'metodo_detalle'), ''), NULLIF(BTRIM(elem->>'detalle'), '')) AS detalle,
      elem->>'cuenta_bancaria_id' AS cuenta_bancaria_id,
      elem->>'caja_fondo_id' AS caja_fondo_id,
      COALESCE((elem->>'comision_monto')::NUMERIC, 0) AS comision_monto,
      (elem->>'monto_neto')::NUMERIC AS monto_neto,
      COALESCE((elem->>'plazo_msi')::INTEGER, 0) AS plazo_msi,
      NULLIF(elem->>'tenant_metodo_pago_id', '')::UUID AS tenant_metodo_pago_id
    FROM jsonb_array_elements(p_pagos) AS elem
  LOOP
    IF v_pago.monto IS NULL OR v_pago.monto <= 0 THEN
      CONTINUE;
    END IF;

    v_prov := CASE
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('Tarjeta', 'Terminal', 'Clip', 'Point') THEN 'Tarjeta'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('Transferencia', 'SPEI') THEN 'Transferencia'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('KueskiPay', 'Kueski') THEN 'KueskiPay'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) = 'Atrato' THEN 'Atrato'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) = 'Stripe' THEN 'Stripe'
      WHEN COALESCE(v_pago.proveedor_pago, v_pago.metodo) IN ('Mercado Pago', 'MSI') THEN 'Mercado Pago'
      ELSE 'Efectivo'
    END;

    v_det := COALESCE(v_pago.detalle, v_pago.metodo || ' en Caja');
    v_ref := COALESCE(v_pago.referencia, 'ORD-' || UPPER(SUBSTRING(p_orden_id::text, 1, 8)));

    IF v_pago.cuenta_bancaria_id IS NOT NULL AND v_pago.cuenta_bancaria_id != '' THEN
      v_cuenta_bancaria_id := v_pago.cuenta_bancaria_id::UUID;
    ELSE
      v_cuenta_bancaria_id := NULL;
    END IF;

    IF v_pago.caja_fondo_id IS NOT NULL AND v_pago.caja_fondo_id != '' THEN
      v_caja_fondo_id := v_pago.caja_fondo_id::UUID;
    ELSIF v_prov = 'Efectivo' THEN
      v_caja_fondo_id := v_fondo_operativo_id;
    ELSE
      v_caja_fondo_id := NULL;
    END IF;

    INSERT INTO public.pagos_orden (
      orden_servicio_id, empresa_id, sucursal_id, monto_total, proveedor_pago,
      metodo_detalle, referencia, estatus, fecha_pago, caja_turno_id,
      cuenta_bancaria_id, caja_fondo_id, comision_monto, monto_neto,
      plazo_msi, tenant_metodo_pago_id
    ) VALUES (
      p_orden_id, v_empresa_id, v_sucursal_id, v_pago.monto, v_prov,
      v_det, v_ref, 'Aprobado', timezone('utc'::text, now()), v_active_turno_id,
      v_cuenta_bancaria_id, v_caja_fondo_id, v_pago.comision_monto,
      COALESCE(v_pago.monto_neto, v_pago.monto - v_pago.comision_monto),
      v_pago.plazo_msi, v_pago.tenant_metodo_pago_id
    );

    IF v_prov = 'Efectivo' AND v_caja_fondo_id IS NOT NULL THEN
      UPDATE public.caja_fondos
      SET saldo_actual = saldo_actual + v_pago.monto, updated_at = now()
      WHERE id = v_caja_fondo_id AND empresa_id = v_empresa_id;
    END IF;

    v_pagos_count := v_pagos_count + 1;
  END LOOP;

  SELECT COALESCE(SUM(monto_total), 0)
  INTO v_nuevo_pagado
  FROM public.pagos_orden
  WHERE orden_servicio_id = p_orden_id
    AND estatus IN ('Aprobado', 'COMPLETADO')
    AND deleted_at IS NULL;

  SELECT COALESCE(SUM(precio_cobrado * GREATEST(1, COALESCE(cantidad, 1))), 0) INTO v_serv_total
  FROM public.orden_servicio_servicios
  WHERE orden_servicio_id = p_orden_id
    AND COALESCE(es_cortesia, false) = false
    AND (estatus_aprobacion IS NULL OR estatus_aprobacion NOT IN ('Diferido', 'Rechazado'));

  SELECT COALESCE(SUM(COALESCE(subtotal, cantidad * precio_unitario)), 0) INTO v_ref_total
  FROM public.orden_servicio_refacciones
  WHERE orden_servicio_id = p_orden_id
    AND COALESCE(es_cortesia, false) = false
    AND (estatus_aprobacion IS NULL OR estatus_aprobacion NOT IN ('Diferido', 'Rechazado'));

  IF v_cot_id IS NOT NULL THEN
    SELECT COALESCE(SUM(subtotal), 0) INTO v_cot_total
    FROM public.detalles_cotizacion
    WHERE cotizacion_id = v_cot_id
      AND COALESCE(es_cortesia, false) = false
      AND (estatus_aprobacion IS NULL OR estatus_aprobacion NOT IN ('Diferido', 'Rechazado'));
  END IF;

  v_total_orden := GREATEST(0, (v_serv_total + v_ref_total + v_cot_total) - v_descuento_efectivo);

  IF v_total_orden > 0 AND v_nuevo_pagado >= (v_total_orden - 0.5) THEN
    v_nuevo_estatus := 'Pagado';
  ELSIF v_nuevo_pagado > 0 THEN
    v_nuevo_estatus := 'Parcial';
  ELSE
    v_nuevo_estatus := 'Pendiente';
  END IF;

  UPDATE public.ordenes_servicio
  SET estatus_pago = v_nuevo_estatus, updated_at = timezone('utc'::text, now())
  WHERE id = p_orden_id;

  RETURN jsonb_build_object(
    'success', true,
    'orden_id', p_orden_id,
    'total_orden', v_total_orden,
    'nuevo_pagado', v_nuevo_pagado,
    'estatus_pago', v_nuevo_estatus,
    'pagos_registrados', v_pagos_count,
    'turno_id', v_active_turno_id
  );
END;
$$;

-- 9. ENDURECER PORTAL PÚBLICO (/orden/[id]): PROYECCIÓN SEGURA SIN COSTOS NI PII SENSIBLE
CREATE OR REPLACE FUNCTION public.obtener_orden_portal_publico(p_orden_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'orden', jsonb_build_object(
      'id', o.id,
      'folio', o.folio,
      'estado', o.estado,
      'sub_estado', o.sub_estado,
      'prioridad', o.prioridad,
      'estatus_pago', o.estatus_pago,
      'nivel_gasolina', o.nivel_gasolina,
      'kilometraje_ingreso', o.kilometraje_ingreso,
      'problema_reportado', o.problema_reportado,
      'diagnostico_tecnico', o.diagnostico_tecnico,
      'notas_recepcion', o.notas_recepcion,
      'bahia_rampa', o.bahia_rampa,
      'fecha_promesa', o.fecha_promesa,
      'fecha_ingreso', o.fecha_ingreso,
      'aprobado_cliente_at', o.aprobado_cliente_at,
      'aprobado_cliente_nombre', o.aprobado_cliente_nombre,
      'checklist_recepcion', o.checklist_recepcion,
      'descuento_efectivo_monto', o.descuento_efectivo_monto
    ),
    'empresa', CASE WHEN emp.id IS NOT NULL THEN jsonb_build_object(
      'id', emp.id,
      'nombre_comercial', emp.nombre_comercial,
      'rfc', emp.rfc,
      'direccion', emp.direccion,
      'tasa_iva', emp.tasa_iva,
      'logo_url', emp.logo_url,
      'color_primario', emp.color_primario,
      'color_sidebar', emp.color_sidebar,
      'eslogan', emp.eslogan,
      'telefono', emp.telefono,
      'email_contacto', emp.email_contacto,
      'sitio_web', emp.sitio_web,
      'terminos_condiciones', emp.terminos_condiciones
    ) ELSE NULL END,
    'sucursal', CASE WHEN suc.id IS NOT NULL THEN jsonb_build_object(
      'id', suc.id,
      'nombre', suc.nombre,
      'codigo', suc.codigo,
      'direccion', suc.direccion,
      'telefono', suc.telefono,
      'gerente', suc.gerente
    ) ELSE NULL END,
    'vehiculo', CASE WHEN v.id IS NOT NULL THEN jsonb_build_object(
      'id', v.id,
      'marca', v.marca,
      'modelo', v.modelo,
      'anio', v.anio,
      'placas', v.placas,
      'vin', v.vin,
      'color', v.color,
      'kilometraje_actual', v.kilometraje_actual,
      'medida_oem', v.medida_oem
    ) ELSE NULL END,
    'cliente', CASE WHEN c.id IS NOT NULL THEN jsonb_build_object(
      'id', c.id,
      'nombre', c.nombre,
      'empresa', c.empresa
    ) ELSE NULL END,
    'mecanico', CASE WHEN mec.id IS NOT NULL THEN jsonb_build_object(
      'id', mec.id,
      'nombre', mec.nombre,
      'puesto', mec.puesto,
      'especialidad', mec.especialidad,
      'color_avatar', mec.color_avatar
    ) ELSE NULL END,
    'asesor', CASE WHEN ase.id IS NOT NULL THEN jsonb_build_object(
      'id', ase.id,
      'nombre', ase.nombre,
      'puesto', ase.puesto,
      'telefono', ase.telefono
    ) ELSE NULL END,
    'servicios', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', oss.id,
        'servicio_id', oss.servicio_id,
        'concepto_personalizado', oss.concepto_personalizado,
        'paquete_operacion', oss.paquete_operacion,
        'es_cortesia', oss.es_cortesia,
        'garantia_especifica', oss.garantia_especifica,
        'precio_cobrado', oss.precio_cobrado,
        'cantidad', oss.cantidad,
        'horas_labor', oss.horas_labor,
        'estatus_aprobacion', oss.estatus_aprobacion,
        'notas', oss.notas,
        'servicio', CASE WHEN st.id IS NOT NULL THEN jsonb_build_object(
          'id', st.id,
          'nombre', st.nombre,
          'descripcion', st.descripcion,
          'categoria', st.categoria,
          'codigo_sku', st.codigo_sku
        ) ELSE NULL END
      ))
      FROM public.orden_servicio_servicios oss
      LEFT JOIN public.servicios_taller st ON st.id = oss.servicio_id
      WHERE oss.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'refacciones', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', osr.id,
        'nombre', osr.nombre,
        'numero_parte', osr.numero_parte,
        'cantidad', osr.cantidad,
        'precio_unitario', osr.precio_unitario,
        'subtotal', osr.subtotal,
        'estatus_aprobacion', osr.estatus_aprobacion,
        'paquete_operacion', osr.paquete_operacion,
        'es_cortesia', osr.es_cortesia,
        'garantia_especifica', osr.garantia_especifica
      ))
      FROM public.orden_servicio_refacciones osr
      WHERE osr.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'llantas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', dc.id,
        'cantidad', dc.cantidad,
        'precio_unitario', dc.precio_unitario,
        'subtotal', dc.subtotal,
        'estatus_aprobacion', dc.estatus_aprobacion,
        'paquete_operacion', dc.paquete_operacion,
        'es_cortesia', dc.es_cortesia,
        'garantia_especifica', dc.garantia_especifica,
        'notas', dc.notas,
        'llanta', CASE WHEN il.id IS NOT NULL THEN jsonb_build_object(
          'id', il.id,
          'marca', il.marca,
          'modelo_llanta', il.modelo_llanta,
          'ancho', il.ancho,
          'perfil', il.perfil,
          'rin', il.rin
        ) ELSE NULL END
      ))
      FROM public.cotizaciones cot
      JOIN public.detalles_cotizacion dc ON dc.cotizacion_id = cot.id
      LEFT JOIN public.inventario_llantas_base il ON il.id = dc.llanta_id
      WHERE cot.id = o.cotizacion_id
    ), '[]'::jsonb),
    'dvi', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', d.id,
        'categoria', d.categoria,
        'punto_inspeccion', d.punto_inspeccion,
        'severidad', d.severidad,
        'observaciones', d.observaciones,
        'recomendacion', d.recomendacion,
        'costo_estimado', d.costo_estimado,
        'foto_url', d.foto_url,
        'estatus_cliente', d.estatus_cliente
      ) ORDER BY d.created_at ASC)
      FROM public.inspecciones_dvi d
      WHERE d.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'fotos_inspeccion', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', f.id,
          'tipo_foto', f.tipo_foto,
          'etiqueta', f.etiqueta,
          'tamano_bytes', f.tamano_bytes,
          'created_at', f.created_at,
          'expira_en', f.expira_en,
          'purgado_at', f.purgado_at,
          'retener_indefinidamente', f.retener_indefinidamente
        )
        ORDER BY CASE f.tipo_foto
          WHEN 'frente' THEN 1
          WHEN 'trasera' THEN 2
          WHEN 'lateral_izq' THEN 3
          WHEN 'lateral_der' THEN 4
          WHEN 'tablero' THEN 5
          ELSE 6
        END, f.created_at ASC
      )
      FROM public.orden_fotos_inspeccion f
      WHERE f.orden_servicio_id = o.id
    ), '[]'::jsonb),
    'pagos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'monto_total', p.monto_total,
        'proveedor_pago', p.proveedor_pago,
        'metodo_detalle', p.metodo_detalle,
        'referencia', p.referencia,
        'estatus', p.estatus,
        'fecha_pago', p.fecha_pago
      ))
      FROM public.pagos_orden p
      WHERE p.orden_servicio_id = o.id AND p.deleted_at IS NULL
    ), '[]'::jsonb),
    'trabajos_diferidos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', td.id,
        'concepto', td.concepto,
        'categoria', td.categoria,
        'severidad', td.severidad,
        'costo_estimado', td.costo_estimado,
        'notas', td.notas,
        'created_at', td.created_at
      ) ORDER BY td.created_at DESC)
      FROM public.trabajos_diferidos td
      WHERE td.orden_origen_id = o.id
    ), '[]'::jsonb)
  ) INTO v_result
  FROM public.ordenes_servicio o
  LEFT JOIN public.empresas emp ON emp.id = o.empresa_id
  LEFT JOIN public.sucursales suc ON suc.id = o.sucursal_id
  LEFT JOIN public.vehiculos v ON v.id = o.vehiculo_id
  LEFT JOIN public.clientes c ON c.id = COALESCE(o.cliente_id, v.cliente_id)
  LEFT JOIN public.empleados mec ON mec.id = o.mecanico_id
  LEFT JOIN public.empleados ase ON ase.id = o.asesor_id
  WHERE o.id = p_orden_id;

  RETURN v_result;
END;
$$;

-- 9B. procesar_aprobacion_portal_cliente (bloquear órdenes cerradas/pagadas + LEFT JOIN + deduplicar diferidos + validar tenant activo)
CREATE OR REPLACE FUNCTION public.procesar_aprobacion_portal_cliente(
  p_orden_id uuid,
  p_servicios_diferidos uuid[],
  p_refacciones_diferidas uuid[],
  p_llantas_diferidas uuid[],
  p_nombre_firma text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orden RECORD;
  v_vehiculo RECORD;
  v_cliente_id UUID;
  v_activo BOOLEAN;
  v_estatus TEXT;
  r_srv RECORD;
  r_ref RECORD;
BEGIN
  SELECT * INTO v_orden FROM public.ordenes_servicio WHERE id = p_orden_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden no encontrada';
  END IF;

  SELECT e.activo, COALESCE(ts.estatus, upper(e.custom_metadata->'suscripcion'->>'estatus'), 'ACTIVO')
  INTO v_activo, v_estatus
  FROM public.empresas e
  LEFT JOIN public.tenant_subscriptions ts ON ts.empresa_id = e.id
  WHERE e.id = v_orden.empresa_id;

  IF v_activo = false OR upper(coalesce(v_estatus, '')) IN ('SOLO_LECTURA', 'SUSPENDIDO', 'CANCELADO') THEN
    RAISE EXCEPTION 'Este taller no se encuentra aceptando aprobaciones digitales en este momento.' USING ERRCODE = '42501';
  END IF;

  IF v_orden.estado IN ('Entregado', 'Cancelado', 'Cancelada') OR v_orden.estatus_pago = 'Pagado' THEN
    RAISE EXCEPTION 'Esta orden ya fue cerrada o pagada y no puede modificarse desde el portal público.' USING ERRCODE = '42501';
  END IF;

  IF v_orden.vehiculo_id IS NOT NULL THEN
    SELECT * INTO v_vehiculo FROM public.vehiculos WHERE id = v_orden.vehiculo_id;
  END IF;
  v_cliente_id := COALESCE(v_vehiculo.cliente_id, v_orden.cliente_id);

  UPDATE public.orden_servicio_servicios
  SET estatus_aprobacion = CASE
    WHEN id = ANY(COALESCE(p_servicios_diferidos, ARRAY[]::UUID[])) THEN 'Diferido'
    ELSE 'Aprobado'
  END
  WHERE orden_servicio_id = p_orden_id;

  -- Deduplicar diferidos previos generados por el portal para esta orden
  DELETE FROM public.trabajos_diferidos
  WHERE orden_origen_id = p_orden_id
    AND notas = 'Diferido por el cliente desde el Portal Digital';

  IF v_orden.vehiculo_id IS NOT NULL THEN
    FOR r_srv IN (
      SELECT oss.precio_cobrado, COALESCE(oss.concepto_personalizado, st.nombre, 'Servicio') AS nombre, st.categoria
      FROM public.orden_servicio_servicios oss
      LEFT JOIN public.servicios_taller st ON st.id = oss.servicio_id
      WHERE oss.orden_servicio_id = p_orden_id
        AND oss.id = ANY(COALESCE(p_servicios_diferidos, ARRAY[]::UUID[]))
    ) LOOP
      INSERT INTO public.trabajos_diferidos (
        vehiculo_id, cliente_id, orden_origen_id, empresa_id, concepto, categoria, severidad, costo_estimado, notas
      ) VALUES (
        v_orden.vehiculo_id, v_cliente_id, p_orden_id, v_orden.empresa_id,
        r_srv.nombre, COALESCE(r_srv.categoria, 'Mantenimiento'), 'amarillo', r_srv.precio_cobrado,
        'Diferido por el cliente desde el Portal Digital'
      );
    END LOOP;
  END IF;

  UPDATE public.orden_servicio_refacciones
  SET estatus_aprobacion = CASE
    WHEN id = ANY(COALESCE(p_refacciones_diferidas, ARRAY[]::UUID[])) THEN 'Diferido'
    ELSE 'Aprobado'
  END
  WHERE orden_servicio_id = p_orden_id;

  IF v_orden.vehiculo_id IS NOT NULL THEN
    FOR r_ref IN (
      SELECT nombre, subtotal
      FROM public.orden_servicio_refacciones
      WHERE orden_servicio_id = p_orden_id
        AND id = ANY(COALESCE(p_refacciones_diferidas, ARRAY[]::UUID[]))
    ) LOOP
      INSERT INTO public.trabajos_diferidos (
        vehiculo_id, cliente_id, orden_origen_id, empresa_id, concepto, categoria, severidad, costo_estimado, notas
      ) VALUES (
        v_orden.vehiculo_id, v_cliente_id, p_orden_id, v_orden.empresa_id,
        'Refacción: ' || r_ref.nombre, 'Refacciones', 'amarillo', r_ref.subtotal,
        'Diferido por el cliente desde el Portal Digital'
      );
    END LOOP;
  END IF;

  IF v_orden.cotizacion_id IS NOT NULL THEN
    UPDATE public.detalles_cotizacion
    SET estatus_aprobacion = CASE
      WHEN id = ANY(COALESCE(p_llantas_diferidas, ARRAY[]::UUID[])) THEN 'Diferido'
      ELSE 'Aprobado'
    END
    WHERE cotizacion_id = v_orden.cotizacion_id;
  END IF;

  UPDATE public.ordenes_servicio
  SET
    aprobado_cliente_at = timezone('utc'::text, now()),
    aprobado_cliente_nombre = COALESCE(NULLIF(TRIM(p_nombre_firma), ''), 'Cliente'),
    sub_estado = 'Autorizada',
    estado = CASE WHEN estado IN ('Citas del Día', 'En Inspección') THEN 'En Rampa' ELSE estado END
  WHERE id = p_orden_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 10. FIJAR search_path EN TODAS LAS FUNCIONES RESTANTES Y REVOCAR anon DE TODAS LAS SECURITY DEFINER NO PÚBLICAS
DO $$
DECLARE
  r RECORD;
  v_public_anon_whitelist text[] := ARRAY[
    'fn_get_public_tenant_branding',
    'obtener_orden_portal_publico',
    'procesar_aprobacion_portal_cliente'
  ];
BEGIN
  -- Fijar search_path en todas las funciones de public que no lo tengan
  FOR r IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args, p.prosecdef, p.proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  LOOP
    IF r.proconfig IS NULL THEN
      EXECUTE format('ALTER FUNCTION public.%I(%s) SET search_path = public;', r.proname, r.args);
    END IF;

    IF r.prosecdef THEN
      IF r.proname = ANY(v_public_anon_whitelist) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC;', r.proname, r.args);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO anon, authenticated, service_role;', r.proname, r.args);
      ELSE
        EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC, anon;', r.proname, r.args);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO authenticated, service_role;', r.proname, r.args);
      END IF;
    END IF;
  END LOOP;
END;
$$;

-- 11. CERRAR ENUMERACIÓN PÚBLICA DE tenant_domains / tenant_estaciones_trabajo Y BUCKET proveedores-evidencias
DROP POLICY IF EXISTS "Lectura publica de dominios para routing" ON public.tenant_domains;
DROP POLICY IF EXISTS "Anyone can read tenant domains" ON public.tenant_domains;
DROP POLICY IF EXISTS "public_read_tenant_domains" ON public.tenant_domains;

DROP POLICY IF EXISTS "Lectura pública de estaciones" ON public.tenant_estaciones_trabajo;
DROP POLICY IF EXISTS "Anon read tenant_estaciones_trabajo" ON public.tenant_estaciones_trabajo;

DROP POLICY IF EXISTS "Public read for evidencias" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload evidencias" ON storage.objects;

CREATE POLICY "Tenant read proveedores-evidencias"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'proveedores-evidencias'
    AND (
      (storage.foldername(name))[1] = public.user_empresa_id()::text
      OR public.is_superadmin()
    )
  );

CREATE POLICY "Tenant upload proveedores-evidencias"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'proveedores-evidencias'
    AND (
      (storage.foldername(name))[1] = public.user_empresa_id()::text
      OR public.is_superadmin()
    )
  );
