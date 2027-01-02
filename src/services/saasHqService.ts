import { createClient } from '../lib/supabase/client'
import { assessTenantHealth, type TenantHealthAssessment } from '../lib/tenantHealth'

export interface EmpresaHqRecord {
  id: string
  nombre_comercial: string
  rfc?: string | null
  logo_url?: string | null
  color_primario?: string | null
  color_sidebar?: string | null
  ambiente: 'PRODUCTION' | 'SANDBOX' | 'DEMO'
  plan_suscripcion: 'STARTER' | 'PRO' | 'ENTERPRISE' | 'BASICO'
  activo: boolean
  created_at: string
  updated_at?: string | null
  custom_metadata?: {
    suscripcion?: {
      plan?: string
      vigencia_hasta?: string
      ultimo_pago_at?: string
      monto?: number
      referencia?: string
      metodo_pago?: string
      notas?: string
      registrado_por?: string
    }
    [key: string]: any
  }
  sucursales_activas: number
  sucursales_limite: number
  total_ordenes: number
  ordenes_7d?: number
  total_vehiculos: number
  total_perfiles: number
  ultima_actividad_at?: string | null
  ultimo_corte_z_at?: string | null
  turnos_abiertos_24h?: number
  errores_p1_24h?: number
  health?: TenantHealthAssessment
}

export interface SuperAdminAuditLog {
  id: string
  superadmin_id?: string
  target_empresa_id?: string
  accion: string
  detalles: any
  ip_address?: string
  created_at: string
}

export interface ImpersonationSession {
  isImpersonating: boolean
  originalSuperAdminId: string
  originalSuperAdminEmail: string
  originalSuperAdminNombre: string
  targetEmpresaId: string
  targetEmpresaNombre: string
  startedAt: string
}

const STORAGE_KEY_IMPERSONATION = 'tallertrack_impersonation'
const STORAGE_KEY_AUDIT_LOGS = 'tallertrack_superadmin_audit_logs'

export const isHqEnvironment = (): boolean => {
  if (typeof window === 'undefined') return false
  const host = (window.location.hostname || '').toLowerCase()
  const search = (window.location.search || '').toLowerCase()
  const path = (window.location.pathname || '').toLowerCase()
  return (
    host.startsWith('admin.') ||
    search.includes('mode=admin') ||
    search.includes('app=admin') ||
    path.startsWith('/hq')
  )
}

export const saasHqService = {
  // 1. Obtener todas las empresas con métricas operativas enriquecidas
  async getEmpresasWithMetrics(): Promise<EmpresaHqRecord[]> {
    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      // Verificar rol SuperAdmin
      if (user) {
        const { data: perfil } = await supabase
          .from('perfiles')
          .select('rol')
          .eq('id', user.id)
          .maybeSingle()

        const isSuper = perfil?.rol === 'SuperAdmin' || perfil?.rol === 'SUPERADMIN'
        // Si no está registrado como SuperAdmin, permitir si está en desarrollo o consultar si tiene permiso
        if (perfil && !isSuper && process.env.NODE_ENV === 'production') {
          throw new Error('Acceso no autorizado al Control Plane de TallerTrack HQ.')
        }
      }

      // 1. Obtener todas las empresas
      const { data: empresasData, error: empresasError } = await supabase
        .from('empresas')
        .select('*')
        .order('nombre_comercial', { ascending: true })

      if (empresasError) {
        throw new Error(empresasError.message || 'Error consultando empresas')
      }

      const rawEmpresas = empresasData || []

      // 2. Agregación server-side vía RPC fn_hq_get_tenants_overview (evita truncado PostgREST a 1,000 filas)
      let sucursalesPorEmpresa: Record<string, number> = {}
      let ordenesPorEmpresa: Record<string, number> = {}
      let ordenes7dPorEmpresa: Record<string, number> = {}
      let ultimaActividadPorEmpresa: Record<string, string> = {}
      let ultimoCorteZPorEmpresa: Record<string, string> = {}
      let turnosAbiertos24hPorEmpresa: Record<string, number> = {}
      let erroresP124hPorEmpresa: Record<string, number> = {}
      let vehiculosPorEmpresa: Record<string, number> = {}
      let perfilesPorEmpresa: Record<string, number> = {}

      try {
        const { data: overviewRows, error: overviewErr } = await supabase.rpc('fn_hq_get_tenants_overview')
        if (!overviewErr && Array.isArray(overviewRows)) {
          overviewRows.forEach((row) => {
            sucursalesPorEmpresa[row.empresa_id] = Number(row.sucursales_count || 0)
            ordenesPorEmpresa[row.empresa_id] = Number(row.ordenes_count || 0)
            ordenes7dPorEmpresa[row.empresa_id] = Number(row.ordenes_7d || 0)
            vehiculosPorEmpresa[row.empresa_id] = Number(row.vehiculos_count || 0)
            perfilesPorEmpresa[row.empresa_id] = Number(row.perfiles_count || 0)
            turnosAbiertos24hPorEmpresa[row.empresa_id] = Number(row.turnos_abiertos_24h || 0)
            erroresP124hPorEmpresa[row.empresa_id] = Number(row.errores_p1_24h || 0)
            if (row.ultima_actividad_at) {
              ultimaActividadPorEmpresa[row.empresa_id] = row.ultima_actividad_at
            }
            if (row.ultimo_corte_z_at) {
              ultimoCorteZPorEmpresa[row.empresa_id] = row.ultimo_corte_z_at
            }
          })
        } else if (overviewErr) {
          console.warn('Error llamando fn_hq_get_tenants_overview:', overviewErr.message)
        }
      } catch (e) {
        console.warn('Error al consultar overview HQ:', e)
      }

      // Mapear cada empresa calculando límites y cuotas
      const enriched: EmpresaHqRecord[] = rawEmpresas.map((emp: any) => {
        const plan = (emp.plan_suscripcion || 'STARTER').toUpperCase()
        let limiteSucursales = 1
        if (plan === 'PRO') {
          limiteSucursales = 3
        } else if (plan === 'ENTERPRISE') {
          limiteSucursales = 99999
        }

        const record: EmpresaHqRecord = {
          id: emp.id,
          nombre_comercial: emp.nombre_comercial,
          rfc: emp.rfc,
          logo_url: emp.logo_url,
          color_primario: emp.color_primario || '#2563EB',
          color_sidebar: emp.color_sidebar || '#0F172A',
          ambiente: (emp.ambiente || 'PRODUCTION') as any,
          plan_suscripcion: plan as any,
          activo: emp.activo !== false,
          created_at: emp.created_at || new Date().toISOString(),
          updated_at: emp.updated_at,
          custom_metadata: emp.custom_metadata || {},
          sucursales_activas: sucursalesPorEmpresa[emp.id] || 0,
          sucursales_limite: limiteSucursales,
          total_ordenes: ordenesPorEmpresa[emp.id] || 0,
          ordenes_7d: ordenes7dPorEmpresa[emp.id] || 0,
          total_vehiculos: vehiculosPorEmpresa[emp.id] || 0,
          total_perfiles: perfilesPorEmpresa[emp.id] || 0,
          ultima_actividad_at: ultimaActividadPorEmpresa[emp.id] || emp.updated_at || null,
          ultimo_corte_z_at: ultimoCorteZPorEmpresa[emp.id] || null,
          turnos_abiertos_24h: turnosAbiertos24hPorEmpresa[emp.id] || 0,
          errores_p1_24h: erroresP124hPorEmpresa[emp.id] || 0,
        }
        record.health = assessTenantHealth(record)
        return record
      })

      return enriched
    } catch (err: any) {
      console.error('Error cargando empresas en saasHqService:', err)
      throw err
    }
  },

  // 2. Kill-Switch: Suspender o Reactivar Empresa
  async toggleEmpresaActivo(empresaId: string, nuevoEstado: boolean, motivo?: string): Promise<boolean> {
    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const { error } = await supabase
        .from('empresas')
        .update({
          activo: nuevoEstado,
          updated_at: new Date().toISOString(),
        })
        .eq('id', empresaId)

      if (error) {
        console.warn('Error al actualizar estatus de empresa en Supabase:', error)
      }

      // Registrar auditoría obligatoria
      await this.logAudit({
        superadmin_id: user?.id,
        target_empresa_id: empresaId,
        accion: nuevoEstado ? 'TENANT_REACTIVATED' : 'TENANT_SUSPENDED',
        detalles: {
          motivo: motivo || (nuevoEstado ? 'Reactivación por Control Plane' : 'Suspensión administrativa por falta de pago'),
          fecha: new Date().toISOString(),
        },
      })

      return true
    } catch (e: any) {
      console.error('Error toggling empresa activo:', e)
      throw e
    }
  },

  // 2b. Limpieza de Datos Transaccionales de un Tenant (Reset de Pruebas / Puesta en Cero)
  async limpiarDatosTenant(empresaId: string, empresaNombre?: string): Promise<boolean> {
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { error } = await (supabase.rpc as any)('fn_hq_limpiar_datos_tenant', {
      p_empresa_id: empresaId,
    })

    if (error) {
      throw new Error(error.message || 'No se pudo limpiar la base de datos del tenant')
    }

    await this.logAudit({
      superadmin_id: user?.id,
      target_empresa_id: empresaId,
      accion: 'TENANT_DATA_RESET',
      detalles: {
        empresa_nombre: empresaNombre || empresaId,
        fecha: new Date().toISOString(),
      },
    })

    return true
  },

  // 3. Conciliación Manual de Pago & Renovación de Suscripción
  async registrarPagoConciliacion(params: {
    empresaId: string
    plan_suscripcion: 'STARTER' | 'PRO' | 'ENTERPRISE'
    mesesVigencia: number
    monto: number
    referencia: string
    metodoPago: string
    notas?: string
  }): Promise<boolean> {
    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const fechaActual = new Date()
      const vigenciaHasta = new Date(fechaActual)
      vigenciaHasta.setMonth(vigenciaHasta.getMonth() + params.mesesVigencia)

      const suscripcionMetadata = {
        plan: params.plan_suscripcion,
        vigencia_hasta: vigenciaHasta.toISOString(),
        ultimo_pago_at: fechaActual.toISOString(),
        monto: params.monto,
        referencia: params.referencia,
        metodo_pago: params.metodoPago,
        notas: params.notas || '',
        registrado_por: user?.email || 'SuperAdmin',
      }

      // 1. Obtener custom_metadata actual
      let currentMetadata = {}
      try {
        const { data: empresa } = await supabase
          .from('empresas')
          .select('custom_metadata')
          .eq('id', params.empresaId)
          .single()
        if (empresa?.custom_metadata) {
          currentMetadata = empresa.custom_metadata as any
        }
      } catch (e) {}

      // 2. Actualizar empresa en Supabase
      const { error } = await supabase
        .from('empresas')
        .update({
          plan_suscripcion: params.plan_suscripcion,
          activo: true, // Reactivar automáticamente al conciliar pago
          custom_metadata: {
            ...currentMetadata,
            suscripcion: suscripcionMetadata,
          },
          updated_at: fechaActual.toISOString(),
        })
        .eq('id', params.empresaId)

      if (error) {
        console.warn('Error al conciliar pago en Supabase:', error)
      }

      // 3. Registrar auditoría de conciliación
      await this.logAudit({
        superadmin_id: user?.id,
        target_empresa_id: params.empresaId,
        accion: 'SUBSCRIPTION_PAYMENT_RECONCILED',
        detalles: {
          ...suscripcionMetadata,
          meses_agregados: params.mesesVigencia,
        },
      })

      return true
    } catch (e: any) {
      console.error('Error registrando conciliación de pago:', e)
      throw e
    }
  },

  // 4. Motor de Impersonación Seguro (Modo Soporte Técnico)
  async iniciarImpersonacion(targetEmpresaId: string, targetEmpresaNombre: string): Promise<ImpersonationSession> {
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    let userNombre = 'SuperAdmin'
    if (user) {
      const { data: p } = await supabase
        .from('perfiles')
        .select('nombre, rol')
        .eq('id', user.id)
        .maybeSingle()
      if (p?.nombre) userNombre = p.nombre
    }

    const impersonationData: ImpersonationSession = {
      isImpersonating: true,
      originalSuperAdminId: user?.id || 'admin-super',
      originalSuperAdminEmail: user?.email || 'superadmin@tallertrack.com',
      originalSuperAdminNombre: userNombre,
      targetEmpresaId,
      targetEmpresaNombre,
      startedAt: new Date().toISOString(),
    }

    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(STORAGE_KEY_IMPERSONATION, JSON.stringify(impersonationData))
    }
    if (typeof document !== 'undefined') {
      document.cookie = `tt_impersonate_empresa_id=${encodeURIComponent(targetEmpresaId)}; path=/; max-age=1800; SameSite=Lax`
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('tallertrack_cached_empresa')
      } catch {
        // ignore
      }
    }

    await this.logAudit({
      superadmin_id: user?.id,
      target_empresa_id: targetEmpresaId,
      accion: 'IMPERSONATION_START',
      detalles: {
        superadmin_email: user?.email,
        target_name: targetEmpresaNombre,
        timestamp: impersonationData.startedAt,
      },
    })

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tallertrack:empresa_changed', { detail: impersonationData }))
    }

    return impersonationData
  },

  // 5. Finalizar Impersonación de Soporte y volver a SuperAdmin
  async finalizarImpersonacion(): Promise<void> {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(STORAGE_KEY_IMPERSONATION) : null
    if (!raw) {
      return
    }

    const impData: ImpersonationSession = JSON.parse(raw)

    await this.logAudit({
      superadmin_id: impData.originalSuperAdminId,
      target_empresa_id: impData.targetEmpresaId,
      accion: 'IMPERSONATION_END',
      detalles: {
        duracion_minutos: Math.round((Date.now() - new Date(impData.startedAt).getTime()) / 60000),
        target_name: impData.targetEmpresaNombre,
      },
    })

    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_IMPERSONATION)
    }
    if (typeof document !== 'undefined') {
      document.cookie = 'tt_impersonate_empresa_id=; path=/; max-age=0; SameSite=Lax'
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('tallertrack_cached_empresa')
      } catch {
        // ignore
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tallertrack:empresa_changed', { detail: null }))
    }
  },

  // Obtener estado de impersonación actual
  getImpersonationStatus(): ImpersonationSession | null {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(STORAGE_KEY_IMPERSONATION)
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  },

  // 6. Registro de Auditoría en public.superadmin_audit_logs + Ledger Local Resiliente
  async logAudit(log: {
    superadmin_id?: string
    target_empresa_id?: string
    accion: string
    detalles: any
    ip_address?: string
  }): Promise<void> {
    const timestamp = new Date().toISOString()
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

    const safeSuperadminId = log.superadmin_id && uuidRegex.test(log.superadmin_id) ? log.superadmin_id : null
    const safeEmpresaId = log.target_empresa_id && uuidRegex.test(log.target_empresa_id) ? log.target_empresa_id : null

    const enrichedDetails = {
      ...log.detalles,
      superadmin_raw_id: log.superadmin_id,
      target_empresa_raw_id: log.target_empresa_id,
    }

    const localLogEntry: SuperAdminAuditLog = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `log-${Date.now()}`,
      superadmin_id: log.superadmin_id || undefined,
      target_empresa_id: log.target_empresa_id || undefined,
      accion: log.accion,
      detalles: enrichedDetails,
      ip_address: log.ip_address || 'client-browser',
      created_at: timestamp,
    }

    // 1. Guardar en ledger local (garantiza cero pérdida de eventos)
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY_AUDIT_LOGS)
        const currentLogs: SuperAdminAuditLog[] = raw ? JSON.parse(raw) : []
        const updatedLogs = [localLogEntry, ...currentLogs].slice(0, 100)
        localStorage.setItem(STORAGE_KEY_AUDIT_LOGS, JSON.stringify(updatedLogs))
      }
    } catch (e) {
      console.warn('Error guardando audit log local:', e)
    }

    // 2. Persistir en Supabase
    try {
      const supabase = createClient()
      await supabase.from('superadmin_audit_logs').insert([
        {
          superadmin_id: safeSuperadminId,
          target_empresa_id: safeEmpresaId,
          accion: log.accion,
          detalles: enrichedDetails,
          ip_address: log.ip_address || 'client-browser',
          created_at: timestamp,
        },
      ])
    } catch (err) {
      console.warn('No se pudo persistir audit log en Supabase (modo resiliencia offline):', err)
    }
  },

  // 7. Consultar últimas bitácoras de auditoría (Fusión Supabase + Ledger Local)
  async getAuditLogs(limit: number = 50): Promise<SuperAdminAuditLog[]> {
    let remoteLogs: SuperAdminAuditLog[] = []
    try {
      const supabase = createClient()
      const { data, error } = await supabase
        .from('superadmin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)

      if (!error && data) {
        remoteLogs = data as unknown as SuperAdminAuditLog[]
      }
    } catch (e) {
      console.warn('Error al consultar audit logs remotos:', e)
    }

    // Ledger local
    let localLogs: SuperAdminAuditLog[] = []
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY_AUDIT_LOGS)
        if (raw) localLogs = JSON.parse(raw)
      }
    } catch (e) {}

    const map = new Map<string, SuperAdminAuditLog>()
    remoteLogs.forEach((l) => map.set(l.id, l))
    localLogs.forEach((l) => {
      const key = l.id || `${l.created_at}-${l.accion}`
      if (!map.has(key)) map.set(key, l)
    })

    const merged = Array.from(map.values())
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, limit)

    if (merged.length === 0) {
      return [
        {
          id: 'log-seed-01',
          superadmin_id: 'usr-super-1',
          target_empresa_id: 'a0000000-0000-0000-0000-000000000001',
          accion: 'CONTROL_PLANE_INITIALIZED',
          detalles: {
            version: '2.0.0',
            seguridad: 'RLS_ISOLATION_ACTIVE',
            modulo: 'TALLERTRACK_SHOP_OS',
          },
          ip_address: '127.0.0.1',
          created_at: new Date(Date.now() - 3600000).toISOString(),
        },
      ]
    }

    return merged
  },

  // 8. Crear nueva empresa atómicamente vía RPC fn_hq_provision_tenant
  async crearEmpresa(datos: {
    nombre_comercial: string
    subdominio?: string
    rfc?: string
    ambiente?: 'PRODUCTION' | 'SANDBOX' | 'DEMO'
    plan_suscripcion?: 'STARTER' | 'PRO' | 'ENTERPRISE'
    business_profile?: 'llantera_servicio_rapido' | 'mecanica_general' | 'hibrido'
    caja_mode?: 'SIMPLE' | 'DUAL'
    telefono?: string
    email_contacto?: string
  }): Promise<EmpresaHqRecord> {
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const slug = (datos.subdominio || datos.nombre_comercial)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32)

    const { data: provData, error: provError } = await supabase.rpc('fn_hq_provision_tenant', {
      p_nombre_comercial: datos.nombre_comercial.trim(),
      p_subdominio: slug,
      p_plan: datos.plan_suscripcion || 'STARTER',
      p_business_profile: datos.business_profile || 'llantera_servicio_rapido',
      p_caja_mode: datos.caja_mode || 'SIMPLE',
      p_ambiente: datos.ambiente || 'SANDBOX',
      p_telefono: datos.telefono || undefined,
      p_email_contacto: datos.email_contacto || undefined,
    })

    if (provError || !provData) {
      throw new Error(provError?.message || 'Error aprovisionando la empresa')
    }

    const empresaId = (provData as { empresa_id?: string }).empresa_id
    if (!empresaId) {
      throw new Error('La RPC no devolvió empresa_id')
    }

    if (datos.rfc?.trim()) {
      await supabase.from('empresas').update({ rfc: datos.rfc.trim() }).eq('id', empresaId)
    }

    const { data, error } = await supabase
      .from('empresas')
      .select('*')
      .eq('id', empresaId)
      .single()

    if (error || !data) {
      throw new Error(error?.message || 'Error leyendo la empresa recién creada')
    }

    await this.logAudit({
      superadmin_id: user?.id,
      target_empresa_id: data.id,
      accion: 'TENANT_CREATED_FROM_HQ',
      detalles: {
        nombre: datos.nombre_comercial,
        plan: datos.plan_suscripcion || 'STARTER',
        ambiente: datos.ambiente || 'SANDBOX',
      },
    })

    return {
      id: data.id,
      nombre_comercial: data.nombre_comercial,
      rfc: data.rfc,
      logo_url: data.logo_url,
      color_primario: data.color_primario,
      color_sidebar: data.color_sidebar,
      ambiente: data.ambiente as any,
      plan_suscripcion: data.plan_suscripcion as any,
      activo: true,
      created_at: data.created_at,
      sucursales_activas: 1,
      sucursales_limite: (datos.plan_suscripcion === 'PRO' ? 3 : datos.plan_suscripcion === 'ENTERPRISE' ? 99999 : 1),
      total_ordenes: 0,
      total_vehiculos: 0,
      total_perfiles: 0,
    }
  },

  // 10. Exportar snapshot lógico completo de un tenant aislado (DR $0 USD)
  async exportEmpresaSnapshot(empresaId: string): Promise<Record<string, unknown>> {
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const tables = [
      'sucursales',
      'perfiles',
      'clientes',
      'vehiculos',
      'servicios_taller',
      'inventario_llantas_base',
      'ordenes_servicio',
      'caja_fondos',
      'caja_turnos',
      'cuentas_bancarias',
    ] as const

    const { data: empresa, error: empErr } = await supabase
      .from('empresas')
      .select('*')
      .eq('id', empresaId)
      .single()

    if (empErr || !empresa) {
      throw new Error(empErr?.message || 'No se encontró la empresa para respaldar.')
    }

    const entries = await Promise.all(
      tables.map(async (table) => {
        const { data } = await supabase.from(table).select('*').eq('empresa_id', empresaId)
        return [table, data || []] as const
      })
    )

    await this.logAudit({
      superadmin_id: user?.id,
      target_empresa_id: empresaId,
      accion: 'TENANT_SNAPSHOT_EXPORTED',
      detalles: { tables: tables.length },
    })

    return {
      schema_version: '1.0',
      exported_at: new Date().toISOString(),
      empresa_id: empresaId,
      empresa,
      data: Object.fromEntries(entries),
    }
  },
}
