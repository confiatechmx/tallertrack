import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";

const { mockRpc } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: mockRpc,
    from: vi.fn(),
  },
}));

vi.mock("@/services/offlineSyncService", () => ({
  offlineSyncService: {
    enqueueMutation: vi.fn(),
  },
}));

vi.mock("@/lib/offline/db", () => ({
  localDB: {
    ordenes_activas: {
      get: vi.fn(),
      update: vi.fn(),
    },
  },
}));

import { MultiPaymentService } from "@/services/multiPaymentService";
import { Combobox } from "@/components/ui/Combobox";
import { DatePicker } from "@/components/ui/DatePicker";

describe("MultiPaymentService (Split con mismo método y MSI) + UI TallerTrack", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("permite registrar 3 pagos con el mismo método (Tarjeta) con distintos montos y referencias", async () => {
    mockRpc.mockResolvedValue({
      data: {
        success: true,
        orden_id: "ord-123",
        pagos_registrados: 3,
      },
      error: null,
    });

    const res = await MultiPaymentService.registrarPagosOrdenMulti({
      ordenId: "ord-123",
      sucursalId: "suc-1",
      pagos: [
        {
          id: "p-1",
          metodo: "Tarjeta",
          monto: 500,
          referencia: "AUTH-101",
          detalle: "BanBajío TPV",
        },
        {
          id: "p-2",
          metodo: "Tarjeta",
          monto: 1200.5,
          referencia: "AUTH-102",
          detalle: "BanBajío TPV",
        },
        {
          id: "p-3",
          metodo: "Tarjeta",
          monto: 300,
          referencia: "AUTH-103",
          detalle: "Mercado Pago Point",
        },
      ],
    });

    expect(res.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    const [rpcName, rpcArgs] = mockRpc.mock.calls[0];
    expect(rpcName).toBe("fn_registrar_pagos_orden_multi");
    expect(rpcArgs.p_pagos).toHaveLength(3);

    expect(rpcArgs.p_pagos[0]).toMatchObject({
      metodo: "Tarjeta",
      proveedor_pago: "Tarjeta",
      monto: 500,
      monto_total: 500,
      referencia: "AUTH-101",
    });
    expect(rpcArgs.p_pagos[1]).toMatchObject({
      metodo: "Tarjeta",
      proveedor_pago: "Tarjeta",
      monto: 1200.5,
      monto_total: 1200.5,
      referencia: "AUTH-102",
    });
    expect(rpcArgs.p_pagos[2]).toMatchObject({
      metodo: "Tarjeta",
      proveedor_pago: "Tarjeta",
      monto: 300,
      monto_total: 300,
      referencia: "AUTH-103",
    });
  });

  it("clasifica MSI como Mercado Pago e incluye plazo MSI en detalle", async () => {
    mockRpc.mockResolvedValue({
      data: { success: true, orden_id: "ord-456", pagos_registrados: 1 },
      error: null,
    });

    await MultiPaymentService.registrarPagosOrdenMulti({
      ordenId: "ord-456",
      pagos: [
        {
          id: "p-msi",
          metodo: "MSI",
          monto: 4500,
          plazoMsi: 6,
          referencia: "MP-999",
        },
      ],
    });

    const [, rpcArgs] = mockRpc.mock.calls[0];
    expect(rpcArgs.p_pagos[0]).toMatchObject({
      metodo: "MSI",
      proveedor_pago: "Mercado Pago",
      monto: 4500,
      monto_total: 4500,
      plazo_msi: 6,
    });
    expect(rpcArgs.p_pagos[0].detalle).toContain("6 MSI");
    expect(rpcArgs.p_pagos[0].metodo_detalle).toContain("6 MSI");
  });

  it("Combobox abre menú en portal, filtra por texto/acentos/keywords y selecciona opción", () => {
    const handleChange = vi.fn();

    function Wrapper() {
      const [val, setVal] = useState("");
      return (
        <Combobox
          value={val}
          onChange={(next) => {
            setVal(next);
            handleChange(next);
          }}
          placeholder="Buscar cliente..."
          searchPlaceholder="Escribe nombre o placas..."
          options={[
            {
              value: "cli-1",
              label: "José Martínez",
              description: "1 auto · 6671112233",
              keywords: "Nissan Versa VJS-456",
            },
            {
              value: "cli-2",
              label: "María López",
              description: "2 autos · 6679998877",
              keywords: "Toyota Hilux VNZ-123",
            },
          ]}
        />
      );
    }

    render(<Wrapper />);
    const trigger = screen.getByRole("button", { name: /Buscar cliente/i });
    fireEvent.click(trigger);

    const searchInput = screen.getByPlaceholderText("Escribe nombre o placas...");
    fireEvent.change(searchInput, { target: { value: "Jose VJS" } });

    expect(screen.getByText("José Martínez")).toBeDefined();
    expect(screen.queryByText("María López")).toBeNull();

    fireEvent.click(screen.getByRole("option", { name: /José Martínez/i }));
    expect(handleChange).toHaveBeenCalledWith("cli-1");
  });

  it("DatePicker abre calendario, permite elegir día, Hoy y Limpiar en formato YYYY-MM-DD", () => {
    const handleChange = vi.fn();

    function Wrapper() {
      const [val, setVal] = useState("2026-12-02");
      return (
        <DatePicker
          value={val}
          onChange={(next) => {
            setVal(next);
            handleChange(next);
          }}
          ariaLabel="Fecha de prueba"
        />
      );
    }

    render(<Wrapper />);
    const trigger = screen.getByRole("button", { name: "Fecha de prueba" });
    expect(trigger.textContent).toContain("02 dic 2026");

    fireEvent.click(trigger);
    const day15 = screen.getByRole("button", { name: "2026-12-15" });
    fireEvent.click(day15);
    expect(handleChange).toHaveBeenLastCalledWith("2026-12-15");

    fireEvent.click(screen.getByRole("button", { name: "Fecha de prueba" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(handleChange).toHaveBeenLastCalledWith("");

    fireEvent.click(screen.getByRole("button", { name: "Fecha de prueba" }));
    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    const now = new Date();
    const expectedToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(handleChange).toHaveBeenLastCalledWith(expectedToday);
  });
});
