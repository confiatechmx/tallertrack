export interface TenantHostInfo {
  isTenantHost: boolean;
  isHqHost?: boolean;
  subdomain: string | null;
  fullDomain: string;
  isCustomDomain?: boolean;
}

const HQ_SUBDOMAINS = new Set(["admin"]);

/**
 * Analiza el hostname de la petición para determinar si corresponde a:
 * - Control Plane HQ (admin.tallertrack.com, admin.localhost)
 * - Un subdominio/dominio de tenant (cova.tallertrack.com, cova.localhost)
 * - O el dominio raíz de la plataforma (tallertrack.com, app.tallertrack.com, localhost).
 *
 * Los query params (?test_domain=, ?subdomain=, ?mode=admin) SOLO se respetan fuera de producción.
 */
export function parseTenantFromHost(
  host: string,
  searchParams?: URLSearchParams | Record<string, string | string[] | undefined>
): TenantHostInfo {
  const cleanHost = (host || "").toLowerCase().split(":")[0].trim();
  const isProd = process.env.NODE_ENV === "production";

  // 1. Parámetros de prueba únicamente en desarrollo / test
  if (!isProd && searchParams) {
    let testDomain: string | undefined;
    let testSub: string | undefined;
    let modeParam: string | undefined;

    if (searchParams instanceof URLSearchParams) {
      testDomain = searchParams.get("test_domain") || undefined;
      testSub = searchParams.get("subdomain") || undefined;
      modeParam = searchParams.get("mode") || searchParams.get("app") || undefined;
    } else if (typeof searchParams === "object") {
      testDomain = typeof searchParams.test_domain === "string" ? searchParams.test_domain : undefined;
      testSub = typeof searchParams.subdomain === "string" ? searchParams.subdomain : undefined;
      const rawMode = searchParams.mode ?? searchParams.app;
      modeParam = typeof rawMode === "string" ? rawMode : undefined;
    }

    if (modeParam && HQ_SUBDOMAINS.has(modeParam.toLowerCase().trim())) {
      return { isTenantHost: false, isHqHost: true, subdomain: null, fullDomain: cleanHost };
    }

    if (testDomain) {
      const cleanTest = testDomain.toLowerCase().trim();
      const sub = cleanTest.includes(".tallertrack.com")
        ? cleanTest.replace(".tallertrack.com", "")
        : cleanTest.split(".")[0];
      if (HQ_SUBDOMAINS.has(sub)) {
        return { isTenantHost: false, isHqHost: true, subdomain: null, fullDomain: cleanTest };
      }
      return { isTenantHost: true, isHqHost: false, subdomain: sub, fullDomain: cleanTest };
    }

    if (testSub) {
      const cleanSub = testSub.toLowerCase().trim();
      if (HQ_SUBDOMAINS.has(cleanSub)) {
        return {
          isTenantHost: false,
          isHqHost: true,
          subdomain: null,
          fullDomain: `${cleanSub}.tallertrack.com`,
        };
      }
      return {
        isTenantHost: true,
        isHqHost: false,
        subdomain: cleanSub,
        fullDomain: `${cleanSub}.tallertrack.com`,
      };
    }
  }

  // 2. Dominios principales de la plataforma central
  const platformHosts = [
    "tallertrack.com",
    "www.tallertrack.com",
    "app.tallertrack.com",
    "localhost",
    "127.0.0.1",
  ];

  if (platformHosts.includes(cleanHost)) {
    return { isTenantHost: false, isHqHost: false, subdomain: null, fullDomain: cleanHost };
  }

  // 3. Subdominios de tallertrack.com (ej. admin.tallertrack.com o cova.tallertrack.com)
  if (cleanHost.endsWith(".tallertrack.com")) {
    const sub = cleanHost.replace(".tallertrack.com", "").trim();
    if (HQ_SUBDOMAINS.has(sub)) {
      return { isTenantHost: false, isHqHost: true, subdomain: null, fullDomain: cleanHost };
    }
    if (sub && sub !== "www" && sub !== "app") {
      return { isTenantHost: true, isHqHost: false, subdomain: sub, fullDomain: cleanHost };
    }
  }

  // 4. Subdominios de localhost para pruebas de desarrollo (ej. admin.localhost o cova.localhost)
  if (cleanHost.endsWith(".localhost")) {
    const sub = cleanHost.replace(".localhost", "").trim();
    if (HQ_SUBDOMAINS.has(sub)) {
      return {
        isTenantHost: false,
        isHqHost: true,
        subdomain: null,
        fullDomain: `${sub}.tallertrack.com`,
      };
    }
    if (sub && sub !== "www" && sub !== "app") {
      return {
        isTenantHost: true,
        isHqHost: false,
        subdomain: sub,
        fullDomain: `${sub}.tallertrack.com`,
      };
    }
  }

  // 5. Dominios personalizados completos (ej. tallerescova.com)
  return {
    isTenantHost: true,
    isHqHost: false,
    subdomain: null,
    fullDomain: cleanHost,
    isCustomDomain: true,
  };
}

/**
 * Retorna el dominio base para compartir cookies de autenticación (SSO) entre subdominios.
 * Para tallertrack.com retorna '.tallertrack.com'.
 */
export function getTenantCookieDomain(host: string): string | undefined {
  const cleanHost = (host || "").toLowerCase().split(":")[0].trim();
  if (cleanHost.includes("tallertrack.com")) {
    return ".tallertrack.com";
  }
  return undefined;
}
