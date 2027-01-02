import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { parseTenantFromHost, getTenantCookieDomain } from '@/lib/tenantRouting'
import { canRoleAccessPath } from '@/lib/rbac'

export async function updateSession(request: NextRequest) {
  const host = request.headers.get('host') || ''
  const tenantHost = parseTenantFromHost(host, request.nextUrl.searchParams)
  const cookieDomain = getTenantCookieDomain(host)

  const requestHeaders = new Headers(request.headers)
  if (tenantHost.isTenantHost) {
    requestHeaders.set('x-tenant-domain', tenantHost.fullDomain)
    if (tenantHost.subdomain) {
      requestHeaders.set('x-tenant-subdomain', tenantHost.subdomain)
    }
  }

  let supabaseResponse = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })

  // Propagar encabezados del tenant para respuesta
  if (tenantHost.isTenantHost) {
    supabaseResponse.headers.set('x-tenant-domain', tenantHost.fullDomain)
    if (tenantHost.subdomain) {
      supabaseResponse.headers.set('x-tenant-subdomain', tenantHost.subdomain)
    }
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          })
          if (tenantHost.isTenantHost) {
            supabaseResponse.headers.set('x-tenant-domain', tenantHost.fullDomain)
            if (tenantHost.subdomain) {
              supabaseResponse.headers.set('x-tenant-subdomain', tenantHost.subdomain)
            }
          }
          cookiesToSet.forEach(({ name, value, options }) => {
            const finalOptions = cookieDomain ? { ...options, domain: cookieDomain } : options
            supabaseResponse.cookies.set(name, value, finalOptions)
          })
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Si no hay sesión válida pero el navegador envió cookies sb-* obsoletas/revocadas, limpiarlas
  if (!user) {
    const staleAuthCookies = request.cookies
      .getAll()
      .filter((c) => c.name.startsWith('sb-'))
    if (staleAuthCookies.length > 0) {
      staleAuthCookies.forEach((c) => {
        supabaseResponse.cookies.set(c.name, '', { path: '/', maxAge: 0 })
        if (cookieDomain) {
          supabaseResponse.cookies.set(c.name, '', {
            path: '/',
            domain: cookieDomain,
            maxAge: 0,
          })
        }
      })
    }
  }

  // Helper para preservar cookies actualizadas/limpiadas al redirigir o reescribir
  const redirectWithCookies = (url: URL) => {
    const redirectRes = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectRes.cookies.set(cookie)
    })
    return redirectRes
  }

  const rewriteWithCookies = (url: URL) => {
    const rewriteRes = NextResponse.rewrite(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      rewriteRes.cookies.set(cookie)
    })
    return rewriteRes
  }

  const pathname = request.nextUrl.pathname

  // 0. En Control Plane HQ dedicado (admin.tallertrack.com / hq.tallertrack.com / admin.localhost)
  if (tenantHost.isHqHost) {
    const isPublicHqRoute =
      pathname.startsWith('/login') ||
      pathname.startsWith('/auth') ||
      pathname.startsWith('/api')

    if (!user && !isPublicHqRoute) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return redirectWithCookies(url)
    }

    if (user) {
      const { data: userPerfil } = await supabase
        .from('perfiles')
        .select('rol')
        .eq('id', user.id)
        .maybeSingle()

      const isSuperAdmin =
        userPerfil?.rol === 'SuperAdmin' || userPerfil?.rol === 'SUPERADMIN'

      if (!isSuperAdmin && !isPublicHqRoute) {
        await supabase.auth.signOut()
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        url.searchParams.set('error', 'unauthorized_hq')
        return redirectWithCookies(url)
      }

      const isImpersonating = Boolean(
        request.cookies.get('tt_impersonate_empresa_id')?.value
      )

      if (isSuperAdmin && !isImpersonating) {
        // URL limpia en admin.tallertrack.com/: reescribir internamente a /hq sin mostrar /hq en el navegador
        if (pathname === '/') {
          const url = request.nextUrl.clone()
          url.pathname = '/hq'
          return rewriteWithCookies(url)
        }
        // Si alguien entra a /hq, /login o cualquier otra ruta sin impersonar, normalizar a /
        if (!isPublicHqRoute) {
          const url = request.nextUrl.clone()
          url.pathname = '/'
          return redirectWithCookies(url)
        }
        if (pathname === '/login') {
          const url = request.nextUrl.clone()
          url.pathname = '/'
          return redirectWithCookies(url)
        }
      }

      if (isSuperAdmin && isImpersonating) {
        if (pathname === '/' || pathname === '/login' || pathname.startsWith('/hq')) {
          const url = request.nextUrl.clone()
          url.pathname = '/tablero'
          return redirectWithCookies(url)
        }
      }
    }

    return supabaseResponse
  }

  // 1. En subdominios de tenant (ej. cova.tallertrack.com o cova.localhost)
  if (tenantHost.isTenantHost) {
    let activeUser = user

    // Validación Zero-Trust: verificar que la sesión activa pertenezca realmente a este tenant (o sea SuperAdmin)
    let tenantUserPerfil: { empresa_id: string | null; rol: string | null } | null = null
    if (activeUser) {
      const [{ data: domainRow }, { data: userPerfil }] = await Promise.all([
        supabase
          .from('tenant_domains')
          .select('empresa_id')
          .eq('domain', tenantHost.fullDomain)
          .eq('verified', true)
          .maybeSingle(),
        supabase
          .from('perfiles')
          .select('empresa_id, rol')
          .eq('id', activeUser.id)
          .maybeSingle(),
      ])

      tenantUserPerfil = userPerfil
      const hostEmpresaId = domainRow?.empresa_id || null
      const isSuperAdmin =
        userPerfil?.rol === 'SuperAdmin' || userPerfil?.rol === 'SUPERADMIN'

      const isTenantMismatch = Boolean(
        hostEmpresaId &&
          userPerfil?.empresa_id &&
          !isSuperAdmin &&
          userPerfil.empresa_id !== hostEmpresaId
      )

      if (isTenantMismatch) {
        // Cerrar inmediatamente la sesión cruzada (ej. sesión Demo de tallertrack.com al abrir cova.tallertrack.com)
        await supabase.auth.signOut()
        activeUser = null
        tenantUserPerfil = null
      }
    }

    // Si entran a la raíz de su subdominio:
    if (pathname === '/') {
      const url = request.nextUrl.clone()
      if (activeUser) {
        url.pathname = '/tablero'
      } else {
        url.pathname = '/login'
      }
      return redirectWithCookies(url)
    }

    // Si ya está autenticado (en el tenant correcto) y visita /login, enviar directo a su tablero
    if (activeUser && pathname === '/login') {
      const url = request.nextUrl.clone()
      url.pathname = '/tablero'
      return redirectWithCookies(url)
    }

    // Si no está autenticado (o su sesión cruzada fue revocada) y la ruta es protegida, enviar a /login
    const isPublicTenantRoute =
      pathname.startsWith('/login') ||
      pathname.startsWith('/auth') ||
      pathname.startsWith('/orden') ||
      pathname.startsWith('/autofactura') ||
      pathname.startsWith('/api')

    if (!activeUser && !isPublicTenantRoute) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return redirectWithCookies(url)
    }

    // Bloquear acceso a /hq desde subdominios de tenant
    if (pathname.startsWith('/hq')) {
      const url = request.nextUrl.clone()
      url.pathname = '/tablero'
      return redirectWithCookies(url)
    }

    // RBAC server-side por rol en rutas del dashboard
    if (activeUser && !isPublicTenantRoute && tenantUserPerfil?.rol) {
      if (!canRoleAccessPath(tenantUserPerfil.rol, pathname)) {
        const url = request.nextUrl.clone()
        url.pathname = '/tablero'
        return redirectWithCookies(url)
      }
    }

    return supabaseResponse
  }

  // 2. En dominio raíz de la plataforma (tallertrack.com / localhost sin subdominio)
  const isPublicRoute =
    pathname === '/' ||
    pathname.startsWith('/privacidad') ||
    pathname.startsWith('/terminos') ||
    pathname.startsWith('/autofactura') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/orden') ||
    pathname.startsWith('/api')

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return redirectWithCookies(url)
  }

  // Bloquear acceso a /hq fuera del host dedicado admin.tallertrack.com
  if (pathname.startsWith('/hq')) {
    const url = request.nextUrl.clone()
    url.pathname = '/tablero'
    return redirectWithCookies(url)
  }

  // RBAC server-side en dominio raíz (incluyendo /hq y todas las rutas del dashboard)
  if (user && !isPublicRoute) {
    const { data: userPerfil } = await supabase
      .from('perfiles')
      .select('rol')
      .eq('id', user.id)
      .maybeSingle()

    if (userPerfil?.rol && !canRoleAccessPath(userPerfil.rol, pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = '/tablero'
      return redirectWithCookies(url)
    }
  }

  // Si ya tiene sesión activa en el sitio principal y visita /login, mandarlo al dashboard
  if (user && pathname === '/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/tablero'
    return redirectWithCookies(url)
  }

  return supabaseResponse
}
