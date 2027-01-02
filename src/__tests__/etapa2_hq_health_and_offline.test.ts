import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { parseTenantFromHost } from "../lib/tenantRouting";
import { assessTenantHealth } from "../lib/tenantHealth";
import { getTenantPrintFormat, getPrintDimensions } from "../lib/printFormat";
import { isNetworkError, offlineSyncService } from "../services/offlineSyncService";
import { updateSession } from "../lib/supabase/middleware";
import type { OutboxMutation } from "../lib/offline/db";

const mockSupabase = {
  from: vi.fn(),
  rpc: vi.fn(),
  auth: {
    getUser: vi.fn(),
    signOut: vi.fn(),
  },
};

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => mockSupabase),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: vi.fn(() => mockSupabase),
}));

// In-memory mock for Dexie outbox_mutaciones
const outboxStore = new Map<string, OutboxMutation>();

vi.mock("@/lib/offline/db", () => ({
  localDB: {
    outbox_mutaciones: {
      add: vi.fn(async (mut: OutboxMutation) => {
        outboxStore.set(mut.id, { ...mut });
        return mut.id;
      }),
      update: vi.fn(async (id: string, changes: Partial<OutboxMutation>) => {
        const existing = outboxStore.get(id);
        if (existing) {
          outboxStore.set(id, { ...existing, ...changes });
        }
        return 1;
      }),
      where: vi.fn(() => ({
        anyOf: (statuses: string[]) => ({
          count: async () =>
            Array.from(outboxStore.values()).filter((m) => statuses.includes(m.status)).length,
          sortBy: async () =>
            Array.from(outboxStore.values())
              .filter((m) => statuses.includes(m.status))
              .sort((a, b) => a.client_recorded_at.localeCompare(b.client_recorded_at)),
        }),
        equals: (status: string) => ({
          count: async () =>
            Array.from(outboxStore.values()).filter((m) => m.status === status).length,
          toArray: async () =>
            Array.from(outboxStore.values()).filter((m) => m.status === status),
        }),
      })),
    },
  },
}));

describe("Etapa 2 — HQ Isolation (admin.tallertrack.com), Health/Billing & Offline Sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    outboxStore.clear();
  });

  describe("HQ Subdomain Routing (solo admin.tallertrack.com)", () => {
    it("identifica admin.tallertrack.com como isHqHost y NO trata hq.tallertrack.com como HQ", () => {
      const adminRes = parseTenantFromHost("admin.tallertrack.com");
      expect(adminRes.isHqHost).toBe(true);
      expect(adminRes.isTenantHost).toBe(false);

      const hqRes = parseTenantFromHost("hq.tallertrack.com");
      expect(hqRes.isHqHost).toBe(false);

      const localAdmin = parseTenantFromHost("admin.localhost:3000");
      expect(localAdmin.isHqHost).toBe(true);
      expect(localAdmin.isTenantHost).toBe(false);

      const modeAdmin = parseTenantFromHost("localhost:3000", new URLSearchParams("mode=admin"));
      expect(modeAdmin.isHqHost).toBe(true);
      expect(modeAdmin.isTenantHost).toBe(false);
    });

    it("redirige a /login si no hay sesión en admin.tallertrack.com", async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
      const req = new NextRequest("https://admin.tallertrack.com/", {
        headers: { host: "admin.tallertrack.com" },
      });
      const res = await updateSession(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/login");
    });

    it("expulsa a usuario no-SuperAdmin que intenta acceder a admin.tallertrack.com/hq", async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u-tenant" } } });
      mockSupabase.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { rol: "Admin" } }),
          }),
        }),
      });

      const req = new NextRequest("https://admin.tallertrack.com/hq", {
        headers: { host: "admin.tallertrack.com" },
      });
      const res = await updateSession(req);
      expect(mockSupabase.auth.signOut).toHaveBeenCalled();
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/login?error=unauthorized_hq");
    });

    it("reescribe internamente admin.tallertrack.com/ hacia /hq manteniendo URL limpia /", async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u-super" } } });
      mockSupabase.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { rol: "SuperAdmin" } }),
          }),
        }),
      });

      const req = new NextRequest("https://admin.tallertrack.com/", {
        headers: { host: "admin.tallertrack.com" },
      });
      const res = await updateSession(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-rewrite")).toContain("/hq");
    });

    it("normaliza admin.tallertrack.com/hq hacia / y permite /tablero solo con cookie de impersonación", async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u-super" } } });
      mockSupabase.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { rol: "SuperAdmin" } }),
          }),
        }),
      });

      const reqHq = new NextRequest("https://admin.tallertrack.com/hq", {
        headers: { host: "admin.tallertrack.com" },
      });
      const resHq = await updateSession(reqHq);
      expect(resHq.status).toBe(307);
      expect(resHq.headers.get("location")).toBe("https://admin.tallertrack.com/");

      const reqImp = new NextRequest("https://admin.tallertrack.com/tablero", {
        headers: {
          host: "admin.tallertrack.com",
          cookie: "tt_impersonate_empresa_id=emp-cova",
        },
      });
      const resImp = await updateSession(reqImp);
      expect(resImp.status).toBe(200);
    });

    it("bloquea acceso a /hq desde subdominio de tenant (cova.tallertrack.com)", async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u-cova" } } });
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === "tenant_domains") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { empresa_id: "emp-cova" } }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { empresa_id: "emp-cova", rol: "Admin" } }),
            }),
          }),
        };
      });

      const req = new NextRequest("https://cova.tallertrack.com/hq", {
        headers: { host: "cova.tallertrack.com" },
      });
      const res = await updateSession(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/tablero");
    });
  });

  describe("Billing SaaS MVP & Tenant Health / Churn Sensor", () => {
    const now = new Date("2026-12-09T12:00:00Z");

    it("clasifica tenant activo al corriente y con actividad reciente como SALUDABLE", () => {
      const res = assessTenantHealth(
        {
          id: "e1",
          nombre_comercial: "Taller Cova",
          activo: true,
          ambiente: "PRODUCTION",
          plan_suscripcion: "PRO",
          total_ordenes: 45,
          total_perfiles: 5,
          ultima_actividad_at: "2026-12-09T10:00:00Z",
          custom_metadata: {
            suscripcion: { vigencia_hasta: "2026-12-30T23:59:59Z", monto: 3999 },
          },
        },
        now
      );
      expect(res.billingStatus).toBe("AL_CORRIENTE");
      expect(res.healthLevel).toBe("SALUDABLE");
      expect(res.healthScore).toBe(100);
      expect(res.churnRisk).toBe(false);
    });

    it("marca GRACIA_7D cuando la suscripción venció hace 3 días", () => {
      const res = assessTenantHealth(
        {
          id: "e2",
          nombre_comercial: "Llantera Norte",
          activo: true,
          ambiente: "PRODUCTION",
          plan_suscripcion: "STARTER",
          total_ordenes: 12,
          total_perfiles: 2,
          ultima_actividad_at: "2026-12-09T09:00:00Z",
          custom_metadata: {
            suscripcion: { vigencia_hasta: "2026-12-06T12:00:00Z" },
          },
        },
        now
      );
      expect(res.billingStatus).toBe("GRACIA_7D");
      expect(res.diasMora).toBe(3);
      expect(res.healthScore).toBe(75);
    });

    it("marca SOLO_LECTURA y churnRisk=true cuando excede 7 días de mora o >48h sin actividad", () => {
      const res = assessTenantHealth(
        {
          id: "e3",
          nombre_comercial: "Taller Sur",
          activo: true,
          ambiente: "PRODUCTION",
          plan_suscripcion: "STARTER",
          total_ordenes: 4,
          total_perfiles: 2,
          ultima_actividad_at: "2026-12-05T12:00:00Z",
          custom_metadata: {
            suscripcion: { vigencia_hasta: "2026-11-28T00:00:00Z" },
          },
        },
        now
      );
      expect(res.billingStatus).toBe("SOLO_LECTURA");
      expect(res.churnRisk).toBe(true);
      expect(res.healthLevel).toBe("RIESGO_CHURN");
    });

    it("marca SUSPENDIDO con score 0 cuando activo=false", () => {
      const res = assessTenantHealth(
        {
          id: "e4",
          nombre_comercial: "Suspendido",
          activo: false,
          ambiente: "PRODUCTION",
          plan_suscripcion: "STARTER",
        },
        now
      );
      expect(res.billingStatus).toBe("SUSPENDIDO");
      expect(res.healthScore).toBe(0);
      expect(res.churnRisk).toBe(false);
    });
  });

  describe("Offline Sync Worker (Dexie Outbox + Sync + Retry)", () => {
    it("distingue errores de red de errores de constraint de Supabase", () => {
      expect(isNetworkError(new Error("Failed to fetch"))).toBe(true);
      expect(isNetworkError({ code: "23505", message: "duplicate key value" })).toBe(false);
    });

    it("sincroniza CREAR_ORDEN sanitizando folio offline, CREAR_VEHICULO_EXPRESS y ACTUALIZAR_ODOMETRO", async () => {
      const upsertedPayloads: Array<{ table: string; data: unknown }> = [];
      const updatedPayloads: Array<{ table: string; data: unknown }> = [];

      mockSupabase.from.mockImplementation((table: string) => ({
        upsert: vi.fn(async (data: unknown) => {
          upsertedPayloads.push({ table, data });
          return { error: null };
        }),
        update: vi.fn((data: unknown) => ({
          eq: vi.fn(async () => {
            updatedPayloads.push({ table, data });
            return { error: null };
          }),
        })),
      }));

      outboxStore.set("m-ord", {
        id: "m-ord",
        empresa_id: "emp-1",
        terminal_id: "T1",
        mutation_type: "CREAR_ORDEN",
        entity_id: "ord-1",
        payload: { id: "ord-1", empresa_id: "emp-1", folio: "ORD-T1-XYZ" },
        status: "pending",
        retry_count: 0,
        client_recorded_at: "2026-12-09T10:00:00Z",
      });

      outboxStore.set("m-veh", {
        id: "m-veh",
        empresa_id: "emp-1",
        terminal_id: "T1",
        mutation_type: "CREAR_VEHICULO_EXPRESS",
        entity_id: "veh-1",
        payload: { id: "veh-1", placas: "VSA-123" },
        status: "pending",
        retry_count: 0,
        client_recorded_at: "2026-12-09T10:01:00Z",
      });

      outboxStore.set("m-odo", {
        id: "m-odo",
        empresa_id: "emp-1",
        terminal_id: "T1",
        mutation_type: "ACTUALIZAR_ODOMETRO",
        entity_id: "veh-1",
        payload: { vehiculo_id: "veh-1", kilometraje_actual: 85200, orden_id: "ord-1", kilometraje_ingreso: 85200 },
        status: "pending",
        retry_count: 0,
        client_recorded_at: "2026-12-09T10:02:00Z",
      });

      const res = await offlineSyncService.syncPendingMutations();
      expect(res).toEqual({ synced: 3, failed: 0 });

      const ordUpsert = upsertedPayloads.find((p) => p.table === "ordenes_servicio")?.data as Record<string, unknown>;
      expect(ordUpsert.folio).toBeUndefined();
      expect((ordUpsert.checklist_recepcion as Record<string, unknown>).folio_offline).toBe("ORD-T1-XYZ");
      expect(upsertedPayloads.some((p) => p.table === "vehiculos")).toBe(true);
      expect(updatedPayloads.some((p) => p.table === "vehiculos")).toBe(true);
      expect(updatedPayloads.some((p) => p.table === "ordenes_servicio")).toBe(true);
    });

    it("omite mutaciones fallidas con >=5 reintentos hasta ejecutar retryFailedMutations()", async () => {
      mockSupabase.from.mockImplementation(() => ({
        upsert: vi.fn(async () => ({ error: null })),
      }));

      outboxStore.set("m-maxed", {
        id: "m-maxed",
        empresa_id: "emp-1",
        terminal_id: "T1",
        mutation_type: "CREAR_VEHICULO_EXPRESS",
        entity_id: "veh-2",
        payload: { id: "veh-2", placas: "ABC-999" },
        status: "failed",
        retry_count: 5,
        client_recorded_at: "2026-12-09T10:00:00Z",
      });

      const skipped = await offlineSyncService.syncPendingMutations();
      expect(skipped).toEqual({ synced: 0, failed: 0 });
      expect(outboxStore.get("m-maxed")?.status).toBe("failed");

      const retried = await offlineSyncService.retryFailedMutations();
      expect(retried).toEqual({ synced: 1, failed: 0 });
      expect(outboxStore.get("m-maxed")?.status).toBe("synced");
    });
  });

  describe("Impresión Parametrizable (Carta vs Ticket 80mm / 58mm)", () => {
    it("usa CARTA por default cuando no hay configuración en custom_metadata", () => {
      const fmt = getTenantPrintFormat(null);
      expect(fmt).toBe("CARTA");
      expect(getPrintDimensions(fmt).isThermal).toBe(false);
      expect(getPrintDimensions(fmt).pageSizeCss).toBe("letter");
    });

    it("respeta TICKET_80MM y TICKET_58MM desde custom_metadata", () => {
      const fmt80 = getTenantPrintFormat({ custom_metadata: { formato_impresion: "TICKET_80MM" } });
      expect(fmt80).toBe("TICKET_80MM");
      expect(getPrintDimensions(fmt80)).toMatchObject({
        isThermal: true,
        widthCss: "80mm",
        pageSizeCss: "80mm auto",
      });

      const fmt58 = getTenantPrintFormat({ custom_metadata: { formato_impresion: "TICKET_58MM" } });
      expect(fmt58).toBe("TICKET_58MM");
      expect(getPrintDimensions(fmt58)).toMatchObject({
        isThermal: true,
        widthCss: "58mm",
        pageSizeCss: "58mm auto",
      });
    });
  });
});
