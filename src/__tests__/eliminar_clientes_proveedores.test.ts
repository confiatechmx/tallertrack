import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockFrom, mockLogCustomEvent } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockLogCustomEvent: vi.fn().mockResolvedValue("audit-id"),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: mockFrom,
    rpc: vi.fn(),
  },
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: mockFrom,
  }),
}));

vi.mock("@/services/auditLogService", () => ({
  auditLogService: {
    logCustomEvent: mockLogCustomEvent,
  },
}));

import { ClienteService } from "@/services/clienteService";
import { ProveedorService } from "@/services/proveedorService";

function createQueryChain(result: any) {
  const chain: any = {
    select: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    or: vi.fn(() => chain),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe("Eliminación segura de Clientes y Proveedores", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("ClienteService.verificarEliminacionCliente", () => {
    it("bloquea la eliminación cuando el cliente tiene órdenes de servicio vía sus vehículos", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") {
          return createQueryChain({
            data: [{ id: "veh-1", marca: "Nissan", modelo: "Versa", placas: "ABC-123" }],
            error: null,
          });
        }
        if (table === "ordenes_servicio") {
          return createQueryChain({ count: 2, error: null });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.verificarEliminacionCliente("cli-1", "emp-1");
      expect(res.canDelete).toBe(false);
      expect(res.error).toBeNull();
      expect(res.blockers).toHaveLength(1);
      expect(res.blockers[0].key).toBe("ordenes_servicio");
      expect(res.blockers[0].label).toContain("2 órdenes de servicio");
    });

    it("reporta múltiples motivos cuando hay cotizaciones, diferidos, historial, citas y oportunidades", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") {
          return createQueryChain({
            data: [{ id: "veh-1", marca: "Toyota", modelo: "Hilux", placas: null }],
            error: null,
          });
        }
        if (table === "cotizaciones") return createQueryChain({ count: 1, error: null });
        if (table === "historial_servicios") return createQueryChain({ count: 3, error: null });
        if (table === "trabajos_diferidos") return createQueryChain({ count: 1, error: null });
        if (table === "citas") return createQueryChain({ count: 2, error: null });
        if (table === "oportunidades_venta") return createQueryChain({ count: 1, error: null });
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.verificarEliminacionCliente("cli-1", "emp-1");
      expect(res.canDelete).toBe(false);
      expect(res.blockers.map((b) => b.key)).toEqual([
        "cotizaciones",
        "historial_servicios",
        "trabajos_diferidos",
        "citas",
        "oportunidades_venta",
      ]);
    });

    it("permite eliminar cuando tiene vehículos sin historial y devuelve advertencia informativa", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") {
          return createQueryChain({
            data: [{ id: "veh-1", marca: "Nissan", modelo: "Versa", placas: "VJS-456" }],
            error: null,
          });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.verificarEliminacionCliente("cli-1", "emp-1");
      expect(res.canDelete).toBe(true);
      expect(res.blockers).toHaveLength(0);
      expect(res.warnings).toHaveLength(1);
      expect(res.warnings?.[0]).toContain("Nissan Versa (VJS-456)");
    });

    it("bloquea la eliminación cuando es el cliente base del sistema (es_sistema = true)", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "clientes") {
          return createQueryChain({
            data: { id: "cli-sys", es_sistema: true },
            error: null,
          });
        }
        if (table === "vehiculos") {
          return createQueryChain({ data: [], error: null });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.verificarEliminacionCliente("cli-sys", "emp-1");
      expect(res.canDelete).toBe(false);
      expect(res.error).toBeNull();
      expect(res.blockers).toHaveLength(1);
      expect(res.blockers[0].key).toBe("cliente_sistema");
    });

    it("permite eliminar sin advertencias cuando no tiene vehículos ni historial", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") {
          return createQueryChain({ data: [], error: null });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.verificarEliminacionCliente("cli-1", "emp-1");
      expect(res.canDelete).toBe(true);
      expect(res.blockers).toHaveLength(0);
      expect(res.warnings).toHaveLength(0);
    });

    it("falla de forma segura (canDelete: false) cuando ocurre un error en consulta", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") {
          return createQueryChain({ data: [], error: null });
        }
        if (table === "cotizaciones") {
          return createQueryChain({ count: null, error: { message: "DB error" } });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.verificarEliminacionCliente("cli-1", "emp-1");
      expect(res.canDelete).toBe(false);
      expect(res.error).toBeTruthy();
    });
  });

  describe("ClienteService.eliminarCliente", () => {
    it("no ejecuta delete si el cliente tiene dependencias", async () => {
      const deleteChain = createQueryChain({ error: null });
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") {
          return createQueryChain({
            data: [{ id: "veh-1", marca: "Ford", modelo: "F-150", placas: "XYZ-1" }],
            error: null,
          });
        }
        if (table === "ordenes_servicio") {
          return createQueryChain({ count: 1, error: null });
        }
        if (table === "clientes") return deleteChain;
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.eliminarCliente({
        clienteId: "cli-1",
        empresaId: "emp-1",
        nombre: "Juan Pérez",
      });

      expect(res.success).toBe(false);
      expect(res.blockers).toHaveLength(1);
      expect(deleteChain.delete).not.toHaveBeenCalled();
    });

    it("ejecuta delete con filtro empresa_id cuando no hay dependencias y registra auditoría", async () => {
      const clientesChain = createQueryChain({ error: null });
      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") return createQueryChain({ data: [], error: null });
        if (table === "clientes") return clientesChain;
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.eliminarCliente({
        clienteId: "cli-1",
        empresaId: "emp-1",
        nombre: "Juan Pérez",
      });

      expect(res.success).toBe(true);
      expect(res.error).toBeNull();
      expect(clientesChain.delete).toHaveBeenCalledTimes(1);
      expect(clientesChain.eq).toHaveBeenCalledWith("id", "cli-1");
      expect(clientesChain.eq).toHaveBeenCalledWith("empresa_id", "emp-1");
      expect(mockLogCustomEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: "clientes",
          entityId: "cli-1",
          action: "DELETE",
        })
      );
    });

    it("traduce el código 23503 de llave foránea a un mensaje claro", async () => {
      const clientesReadChain = createQueryChain({
        data: { id: "cli-1", es_sistema: false },
        error: null,
      });
      const clientesDeleteChain = createQueryChain({
        error: { code: "23503", message: "foreign key violation" },
      });
      let cliCalls = 0;

      mockFrom.mockImplementation((table: string) => {
        if (table === "vehiculos") return createQueryChain({ data: [], error: null });
        if (table === "clientes") {
          cliCalls += 1;
          return cliCalls === 1 ? clientesReadChain : clientesDeleteChain;
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ClienteService.eliminarCliente({
        clienteId: "cli-1",
        empresaId: "emp-1",
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain("registros asociados");
    });
  });

  describe("ProveedorService.verificarEliminacionProveedor", () => {
    it("bloquea cuando el proveedor tiene saldo deudor, compras, abonos o refacciones vinculadas", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "proveedores") {
          return createQueryChain({
            data: {
              id: "prov-1",
              nombre_comercial: "Autopartes del Norte",
              saldo_deudor_actual: 1500,
            },
            error: null,
          });
        }
        if (table === "compras_proveedores") return createQueryChain({ count: 3, error: null });
        if (table === "proveedores_abonos") return createQueryChain({ count: 1, error: null });
        if (table === "orden_servicio_refacciones") {
          return createQueryChain({ count: 4, error: null });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ProveedorService.verificarEliminacionProveedor("prov-1", "emp-1");
      expect(res.canDelete).toBe(false);
      expect(res.error).toBeNull();
      expect(res.blockers.map((b) => b.key)).toEqual([
        "saldo_deudor",
        "compras_proveedores",
        "proveedores_abonos",
        "orden_servicio_refacciones",
      ]);
    });

    it("permite eliminar cuando no tiene saldo ni registros vinculados", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "proveedores") {
          return createQueryChain({
            data: {
              id: "prov-1",
              nombre_comercial: "Proveedor Nuevo",
              saldo_deudor_actual: 0,
            },
            error: null,
          });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ProveedorService.verificarEliminacionProveedor("prov-1", "emp-1");
      expect(res.canDelete).toBe(true);
      expect(res.blockers).toHaveLength(0);
    });

    it("falla de forma segura cuando alguna consulta devuelve error", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "proveedores") {
          return createQueryChain({ data: null, error: null });
        }
        if (table === "compras_proveedores") {
          return createQueryChain({ count: null, error: { message: "timeout" } });
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ProveedorService.verificarEliminacionProveedor("prov-1", "emp-1");
      expect(res.canDelete).toBe(false);
      expect(res.error).toBeTruthy();
    });
  });

  describe("ProveedorService.eliminarProveedor", () => {
    it("no ejecuta delete si el proveedor tiene compras asociadas", async () => {
      const provChain = createQueryChain({
        data: { id: "prov-1", nombre_comercial: "Llantera XYZ", saldo_deudor_actual: 0 },
        error: null,
      });
      mockFrom.mockImplementation((table: string) => {
        if (table === "proveedores") return provChain;
        if (table === "compras_proveedores") return createQueryChain({ count: 1, error: null });
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ProveedorService.eliminarProveedor({
        proveedorId: "prov-1",
        empresaId: "emp-1",
        nombre: "Llantera XYZ",
      });

      expect(res.success).toBe(false);
      expect(res.blockers).toHaveLength(1);
      expect(provChain.delete).not.toHaveBeenCalled();
    });

    it("ejecuta delete con filtro empresa_id cuando no hay dependencias y registra auditoría", async () => {
      const provChain = createQueryChain({
        data: { id: "prov-1", nombre_comercial: "Proveedor Limpio", saldo_deudor_actual: 0 },
        error: null,
      });
      mockFrom.mockImplementation((table: string) => {
        if (table === "proveedores") return provChain;
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ProveedorService.eliminarProveedor({
        proveedorId: "prov-1",
        empresaId: "emp-1",
        nombre: "Proveedor Limpio",
      });

      expect(res.success).toBe(true);
      expect(res.error).toBeNull();
      expect(provChain.delete).toHaveBeenCalledTimes(1);
      expect(provChain.eq).toHaveBeenCalledWith("id", "prov-1");
      expect(provChain.eq).toHaveBeenCalledWith("empresa_id", "emp-1");
      expect(mockLogCustomEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: "proveedores",
          entityId: "prov-1",
          action: "DELETE",
        })
      );
    });

    it("traduce error 23503 de Postgres al eliminar proveedor", async () => {
      const provReadChain = createQueryChain({
        data: { id: "prov-1", nombre_comercial: "Proveedor", saldo_deudor_actual: 0 },
        error: null,
      });
      const provDeleteChain = createQueryChain({
        error: { code: "23503", message: "fk violation" },
      });
      let provCalls = 0;

      mockFrom.mockImplementation((table: string) => {
        if (table === "proveedores") {
          provCalls += 1;
          return provCalls === 1 ? provReadChain : provDeleteChain;
        }
        return createQueryChain({ count: 0, error: null });
      });

      const res = await ProveedorService.eliminarProveedor({
        proveedorId: "prov-1",
        empresaId: "emp-1",
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain("compras, abonos o refacciones asociadas");
    });
  });
});
