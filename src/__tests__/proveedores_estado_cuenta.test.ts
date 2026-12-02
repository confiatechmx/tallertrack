import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    storage: {
      from: vi.fn().mockReturnValue({
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: vi.fn().mockReturnValue({
          data: { publicUrl: "https://mock.storage/proveedores/test-img.jpg" },
        }),
      }),
    },
  },
}));

import {
  getLocalDateString,
  addDaysLocal,
  addMonthsLocal,
  ordenarComprasFIFO,
  calcularAntiguedadSaldos,
  construirKardexProveedor,
  calcularEstadoVencimiento,
} from "@/lib/proveedoresUtils";
import { ProveedorService } from "@/services/proveedorService";

describe("Blindaje Proveedores & Estados de Cuenta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. Fechas Locales sin Drift UTC", () => {
    it("formatea fecha local YYYY-MM-DD incluso en horas nocturnas locales", () => {
      // 2026-11-15 23:45:00 hora local sigue siendo 2026-11-15
      const dt = new Date(2026, 10, 15, 23, 45, 0);
      expect(getLocalDateString(dt)).toBe("2026-11-15");
    });

    it("suma y resta días locales correctamente sin desfase", () => {
      expect(addDaysLocal("2026-11-28", 5)).toBe("2026-12-03");
      expect(addDaysLocal("2026-11-03", -5)).toBe("2026-10-29");
    });

    it("suma meses ajustando fin de mes (31 ene + 1 mes -> 28 feb)", () => {
      expect(addMonthsLocal("2026-01-31", 1)).toBe("2026-02-28");
      expect(addMonthsLocal("2026-10-15", 3)).toBe("2027-01-15");
    });
  });

  describe("2. Ordenamiento FIFO Real (Vencidas / Más Antiguas Primero)", () => {
    it("ordena por fecha_limite_pago ASC y deja sin fecha límite al final", () => {
      const compras = [
        {
          id: "c-nueva",
          folio_ticket_nota: "F-3",
          descripcion: "Nueva",
          monto_costo: 1000,
          monto_saldo_pendiente: 1000,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-11-20",
          fecha_limite_pago: "2026-12-05",
          created_at: "2026-11-20T12:00:00Z",
        },
        {
          id: "c-sin-fecha",
          folio_ticket_nota: "F-4",
          descripcion: "Sin fecha límite",
          monto_costo: 500,
          monto_saldo_pendiente: 500,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-11-01",
          fecha_limite_pago: null,
          created_at: "2026-11-01T12:00:00Z",
        },
        {
          id: "c-vencida",
          folio_ticket_nota: "F-1",
          descripcion: "Vencida",
          monto_costo: 800,
          monto_saldo_pendiente: 800,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-10-10",
          fecha_limite_pago: "2026-10-25",
          created_at: "2026-10-10T12:00:00Z",
        },
        {
          id: "c-intermedia",
          folio_ticket_nota: "F-2",
          descripcion: "Intermedia",
          monto_costo: 600,
          monto_saldo_pendiente: 600,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-11-05",
          fecha_limite_pago: "2026-11-20",
          created_at: "2026-11-05T12:00:00Z",
        },
      ];

      const ordenadas = ordenarComprasFIFO(compras);
      expect(ordenadas.map((c) => c.id)).toEqual([
        "c-vencida",
        "c-intermedia",
        "c-nueva",
        "c-sin-fecha",
      ]);
    });
  });

  describe("3. Antigüedad de Saldos (Aging) y Semáforo de Vencimientos", () => {
    const hoy = "2026-12-02";

    it("clasifica correctamente al corriente, 1-15d, 16-30d, +30d y excluye CANCELADO", () => {
      const compras = [
        {
          id: "1",
          folio_ticket_nota: "A-1",
          descripcion: "Al corriente",
          monto_costo: 1000,
          monto_saldo_pendiente: 1000,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-11-25",
          fecha_limite_pago: "2026-12-06", // por vencer en 4d
        },
        {
          id: "2",
          folio_ticket_nota: "A-2",
          descripcion: "Vencida 10 días",
          monto_costo: 2000,
          monto_saldo_pendiente: 1500,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PARCIAL",
          fecha_compra: "2026-11-07",
          fecha_limite_pago: "2026-11-22", // -10d
        },
        {
          id: "3",
          folio_ticket_nota: "A-3",
          descripcion: "Vencida 22 días",
          monto_costo: 3000,
          monto_saldo_pendiente: 3000,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-10-25",
          fecha_limite_pago: "2026-11-10", // -22d
        },
        {
          id: "4",
          folio_ticket_nota: "A-4",
          descripcion: "Vencida 45 días",
          monto_costo: 4000,
          monto_saldo_pendiente: 4000,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-10-01",
          fecha_limite_pago: "2026-10-18", // -45d
        },
        {
          id: "5",
          folio_ticket_nota: "A-5",
          descripcion: "Cancelada (no debe sumar)",
          monto_costo: 9999,
          monto_saldo_pendiente: 9999,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "CANCELADO",
          fecha_compra: "2026-10-01",
          fecha_limite_pago: "2026-10-15",
        },
      ];

      const aging = calcularAntiguedadSaldos(compras, hoy);
      expect(aging.alCorriente).toBe(1000);
      expect(aging.vencido1a15).toBe(1500);
      expect(aging.vencido16a30).toBe(3000);
      expect(aging.vencidoMas30).toBe(4000);
      expect(aging.montoVencido).toBe(8500);
      expect(aging.conteoVencidas).toBe(3);
      expect(aging.montoPorVencer).toBe(1000);
      expect(aging.conteoPorVencer).toBe(1);
      expect(aging.totalPendiente).toBe(9500);
    });

    it("calcula el estado de vencimiento individual correctamente", () => {
      expect(calcularEstadoVencimiento("2026-11-28", 500, "PENDIENTE", hoy).estado).toBe("VENCIDO");
      expect(calcularEstadoVencimiento("2026-12-02", 500, "PENDIENTE", hoy).estado).toBe("VENCE_HOY");
      expect(calcularEstadoVencimiento("2026-12-05", 500, "PENDIENTE", hoy).estado).toBe("POR_VENCER");
      expect(calcularEstadoVencimiento("2026-12-20", 500, "PENDIENTE", hoy).estado).toBe("AL_CORRIENTE");
      expect(calcularEstadoVencimiento("2026-11-01", 0, "PAGADO", hoy).estado).toBe("LIQUIDADO");
      expect(calcularEstadoVencimiento("2026-11-01", 500, "CANCELADO", hoy).estado).toBe("CANCELADO");
    });
  });

  describe("4. Kardex Cronológico y Saldo Corriente", () => {
    it("calcula saldo acumulado tras cargos a crédito, abonos y excluye contado/canceladas", () => {
      const compras = [
        {
          id: "c1",
          folio_ticket_nota: "T-100",
          descripcion: "Amortiguadores",
          monto_costo: 3000,
          monto_saldo_pendiente: 1000,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PARCIAL",
          fecha_compra: "2026-11-01",
          created_at: "2026-11-01T10:00:00Z",
        },
        {
          id: "c2-contado",
          folio_ticket_nota: "T-101",
          descripcion: "Bujías (Contado)",
          monto_costo: 450,
          monto_saldo_pendiente: 0,
          fuente_pago: "CAJA_CHICA",
          estatus_pago: "PAGADO",
          fecha_compra: "2026-11-02",
          created_at: "2026-11-02T10:00:00Z",
        },
        {
          id: "c3-cancelada",
          folio_ticket_nota: "T-102",
          descripcion: "Duplicada",
          monto_costo: 1500,
          monto_saldo_pendiente: 0,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "CANCELADO",
          fecha_compra: "2026-11-03",
          created_at: "2026-11-03T10:00:00Z",
        },
        {
          id: "c4",
          folio_ticket_nota: "T-103",
          descripcion: "Llantas",
          monto_costo: 5000,
          monto_saldo_pendiente: 5000,
          fuente_pago: "CREDITO_PENDIENTE",
          estatus_pago: "PENDIENTE",
          fecha_compra: "2026-11-10",
          created_at: "2026-11-10T10:00:00Z",
        },
      ];

      const abonos = [
        {
          id: "a1",
          compra_id: "c1",
          monto: 2000,
          metodo_pago: "TRANSFERENCIA",
          referencia: "SPEI-01",
          fecha_abono: "2026-11-05T15:00:00Z",
          compra: { id: "c1", folio_ticket_nota: "T-100", descripcion: "Amortiguadores" },
        },
      ];

      const kardex = construirKardexProveedor(compras, abonos);
      expect(kardex.totalCargosCredito).toBe(8000);
      expect(kardex.totalAbonos).toBe(2000);
      expect(kardex.saldoCalculado).toBe(6000);
      expect(kardex.totalComprasContado).toBe(450);
      expect(kardex.movimientos).toHaveLength(3);
      expect(kardex.movimientos.map((m) => m.saldoAcumulado)).toEqual([3000, 1000, 6000]);
    });
  });

  describe("5. Integridad de ProveedorService y RPCs", () => {
    it('adjuntarEvidenciaCompra envía evidencia_tipo = "IMAGE" (no "FOTO") para imágenes', async () => {
      const { supabase } = await import("@/lib/supabase");
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });
      (supabase.from as any).mockReturnValue({ update: mockUpdate });

      const fakeImage = new File(["dummy"], "ticket.jpg", { type: "image/jpeg" });
      const res = await ProveedorService.adjuntarEvidenciaCompra(
        "compra-1",
        fakeImage,
        "emp-1",
        "prov-1"
      );

      expect(res.error).toBeNull();
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          evidencia_tipo: "IMAGE",
        })
      );

      const fakePdf = new File(["dummy"], "factura.pdf", { type: "application/pdf" });
      await ProveedorService.adjuntarEvidenciaCompra("compra-2", fakePdf, "emp-1", "prov-1");
      expect(mockUpdate).toHaveBeenLastCalledWith(
        expect.objectContaining({
          evidencia_tipo: "PDF",
        })
      );
    });

    it("registrarAbonoMultiplesTickets invoca RPC atómico fn_registrar_abono_multi_ticket cuando está disponible", async () => {
      const { supabase } = await import("@/lib/supabase");
      (supabase.rpc as any).mockResolvedValueOnce({
        data: {
          success: true,
          abonos: [{ id: "ab-1", monto: 1200 }, { id: "ab-2", monto: 800 }],
        },
        error: null,
      });

      const res = await ProveedorService.registrarAbonoMultiplesTickets({
        empresa_id: "emp-1",
        sucursal_id: "suc-1",
        caja_turno_id: "turno-1",
        proveedor_id: "prov-1",
        metodo_pago: "EFECTIVO_CAJA",
        referencia: "REC-09",
        comprobante_url: "https://mock.storage/abono.jpg",
        items: [
          { compra_id: "c-1", monto: 1200, folio_ticket_nota: "F-1" },
          { compra_id: "c-2", monto: 800, folio_ticket_nota: "F-2" },
        ],
      });

      expect(supabase.rpc).toHaveBeenCalledWith(
        "fn_registrar_abono_multi_ticket",
        expect.objectContaining({
          p_empresa_id: "emp-1",
          p_sucursal_id: "suc-1",
          p_caja_turno_id: "turno-1",
          p_proveedor_id: "prov-1",
          p_metodo_pago: "EFECTIVO_CAJA",
          p_comprobante_url: "https://mock.storage/abono.jpg",
        })
      );
      expect(res.success).toBe(true);
      expect(res.abonosCreados).toHaveLength(2);
    });

    it("cancelarCompraProveedor invoca RPC fn_cancelar_compra_proveedor y retorna saldo y caja revertidos", async () => {
      const { supabase } = await import("@/lib/supabase");
      (supabase.rpc as any).mockResolvedValueOnce({
        data: { success: true, saldo_revertido: 2450, movimiento_caja_revertido: true },
        error: null,
      });

      const res = await ProveedorService.cancelarCompraProveedor("compra-99", "Nota duplicada");

      expect(supabase.rpc).toHaveBeenCalledWith("fn_cancelar_compra_proveedor", {
        p_compra_id: "compra-99",
        p_motivo: "Nota duplicada",
      });
      expect(res.success).toBe(true);
      expect(res.saldoRevertido).toBe(2450);
      expect(res.movimientoCajaRevertido).toBe(true);
    });

    it("obtenerComprasPorOrden excluye tickets con estatus_pago CANCELADO", async () => {
      const { supabase } = await import("@/lib/supabase");
      const mockOrder = vi.fn().mockResolvedValue({
        data: [
          { id: "c-activa", folio_ticket_nota: "T-10", estatus_pago: "PAGADO" },
          { id: "c-cancelada", folio_ticket_nota: "T-11", estatus_pago: "CANCELADO" },
        ],
        error: null,
      });
      const mockEq = vi.fn().mockReturnValue({ order: mockOrder });
      (supabase.from as any).mockReturnValue({
        select: vi.fn().mockReturnValue({ eq: mockEq }),
      });

      const res = await ProveedorService.obtenerComprasPorOrden("orden-1");
      expect(res.error).toBeNull();
      expect(res.data).toHaveLength(1);
      expect(res.data[0].id).toBe("c-activa");
    });
  });
});
