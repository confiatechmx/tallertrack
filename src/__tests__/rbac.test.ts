import { describe, it, expect } from "vitest";
import { canRoleAccessPath, normalizeUserRole } from "@/lib/rbac";

describe("rbac — Matriz de permisos por rol en Dashboard", () => {
  it("normaliza variantes de roles del taller", () => {
    expect(normalizeUserRole("SuperAdmin")).toBe("SUPERADMIN");
    expect(normalizeUserRole("Administrador")).toBe("ADMIN");
    expect(normalizeUserRole("Dueño")).toBe("ADMIN");
    expect(normalizeUserRole("Cajero")).toBe("CAJERO");
    expect(normalizeUserRole("Asesor")).toBe("ASESOR");
    expect(normalizeUserRole("Vendedor")).toBe("ASESOR");
    expect(normalizeUserRole("Mecánico")).toBe("MECANICO");
    expect(normalizeUserRole("")).toBe("UNKNOWN");
  });

  it("Mecánico solo accede a piso y catálogos operativos (sin caja, reportes, auditoría ni configuración)", () => {
    expect(canRoleAccessPath("Mecánico", "/tablero")).toBe(true);
    expect(canRoleAccessPath("Mecánico", "/agenda")).toBe(true);
    expect(canRoleAccessPath("Mecánico", "/inventario")).toBe(true);
    expect(canRoleAccessPath("Mecánico", "/servicios")).toBe(true);

    expect(canRoleAccessPath("Mecánico", "/caja")).toBe(false);
    expect(canRoleAccessPath("Mecánico", "/reportes")).toBe(false);
    expect(canRoleAccessPath("Mecánico", "/auditoria")).toBe(false);
    expect(canRoleAccessPath("Mecánico", "/configuracion")).toBe(false);
    expect(canRoleAccessPath("Mecánico", "/proveedores")).toBe(false);
    expect(canRoleAccessPath("Mecánico", "/hq")).toBe(false);
  });

  it("Cajero accede a /caja y operación, pero NO a /reportes, /auditoria, /proveedores, /configuracion ni /hq", () => {
    expect(canRoleAccessPath("Cajero", "/caja")).toBe(true);
    expect(canRoleAccessPath("Cajero", "/tablero")).toBe(true);
    expect(canRoleAccessPath("Cajero", "/clientes/123")).toBe(true);

    expect(canRoleAccessPath("Cajero", "/reportes")).toBe(false);
    expect(canRoleAccessPath("Cajero", "/auditoria")).toBe(false);
    expect(canRoleAccessPath("Cajero", "/proveedores")).toBe(false);
    expect(canRoleAccessPath("Cajero", "/configuracion")).toBe(false);
    expect(canRoleAccessPath("Cajero", "/hq")).toBe(false);
  });

  it("Asesor/Vendedor NO accede a /caja ni rutas administrativas", () => {
    expect(canRoleAccessPath("Asesor", "/ventas")).toBe(true);
    expect(canRoleAccessPath("Asesor", "/clientes")).toBe(true);
    expect(canRoleAccessPath("Asesor", "/caja")).toBe(false);
    expect(canRoleAccessPath("Asesor", "/reportes")).toBe(false);
    expect(canRoleAccessPath("Asesor", "/configuracion")).toBe(false);
  });

  it("Administrador accede a todo el taller excepto /hq; SuperAdmin accede a todo incluyendo /hq", () => {
    expect(canRoleAccessPath("Administrador", "/caja")).toBe(true);
    expect(canRoleAccessPath("Administrador", "/reportes")).toBe(true);
    expect(canRoleAccessPath("Administrador", "/auditoria")).toBe(true);
    expect(canRoleAccessPath("Administrador", "/configuracion")).toBe(true);
    expect(canRoleAccessPath("Administrador", "/hq")).toBe(false);

    expect(canRoleAccessPath("SuperAdmin", "/hq")).toBe(true);
    expect(canRoleAccessPath("SuperAdmin", "/configuracion")).toBe(true);
  });
});
