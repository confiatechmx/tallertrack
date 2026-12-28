/**
 * Matriz RBAC centralizada para TallerTrack (Middleware + Sidebar + Guards).
 */

export type NormalizedRole =
  | "SUPERADMIN"
  | "ADMIN"
  | "CAJERO"
  | "ASESOR"
  | "MECANICO"
  | "UNKNOWN";

export function normalizeUserRole(rol?: string | null): NormalizedRole {
  const r = String(rol || "").trim().toLowerCase();
  if (!r) return "UNKNOWN";
  if (r === "superadmin" || r === "super_admin") return "SUPERADMIN";
  if (
    r === "admin" ||
    r === "administrador" ||
    r === "owner" ||
    r === "dueño" ||
    r === "dueno" ||
    r === "gerente"
  ) {
    return "ADMIN";
  }
  if (r === "cajero" || r === "caja") return "CAJERO";
  if (
    r === "asesor" ||
    r === "vendedor" ||
    r === "ventas" ||
    r === "recepcion" ||
    r === "recepción"
  ) {
    return "ASESOR";
  }
  if (r === "mecánico" || r === "mecanico" || r === "tecnico" || r === "técnico") {
    return "MECANICO";
  }
  return "UNKNOWN";
}

const ROUTE_ALLOWED_ROLES: Array<{ prefix: string; roles: NormalizedRole[] }> = [
  { prefix: "/hq", roles: ["SUPERADMIN"] },
  { prefix: "/configuracion", roles: ["SUPERADMIN", "ADMIN"] },
  { prefix: "/reportes", roles: ["SUPERADMIN", "ADMIN"] },
  { prefix: "/auditoria", roles: ["SUPERADMIN", "ADMIN"] },
  { prefix: "/proveedores", roles: ["SUPERADMIN", "ADMIN"] },
  { prefix: "/caja", roles: ["SUPERADMIN", "ADMIN", "CAJERO"] },
  { prefix: "/resumen", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR"] },
  { prefix: "/dashboard", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR"] },
  { prefix: "/ventas", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR"] },
  { prefix: "/clientes", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR"] },
  { prefix: "/mensajes", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR"] },
  { prefix: "/tablero", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR", "MECANICO"] },
  { prefix: "/agenda", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR", "MECANICO"] },
  { prefix: "/inventario", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR", "MECANICO"] },
  { prefix: "/servicios", roles: ["SUPERADMIN", "ADMIN", "CAJERO", "ASESOR", "MECANICO"] },
];

/**
 * Determina si un rol tiene permiso para visitar una ruta del Dashboard.
 * Rutas fuera de la matriz (públicas o auth) retornan true.
 */
export function canRoleAccessPath(rol: string | null | undefined, pathname: string): boolean {
  const cleanPath = pathname.split("?")[0] || "/";
  const rule = ROUTE_ALLOWED_ROLES.find(
    (entry) => cleanPath === entry.prefix || cleanPath.startsWith(`${entry.prefix}/`)
  );
  if (!rule) return true;
  const normalized = normalizeUserRole(rol);
  return rule.roles.includes(normalized);
}
