import { createClient } from "@/lib/supabase/client";
import {
  computeCxpAlerts,
  type CxpAlertsSummary,
  type CxpCompraInput,
} from "@/lib/cxcCxpEngine";

export const CxcCxpService = {
  async actualizarCreditoCliente(params: {
    empresaId: string;
    clienteId: string;
    creditoHabilitado: boolean;
    limiteCredito: number;
    diasCredito: number;
  }): Promise<{ success: boolean; error: string | null }> {
    const supabase = createClient();
    const { error } = await supabase
      .from("clientes")
      .update({
        credito_habilitado: params.creditoHabilitado,
        limite_credito: Math.max(0, Number(params.limiteCredito) || 0),
        dias_credito: Math.min(180, Math.max(0, Math.round(Number(params.diasCredito) || 15))),
      })
      .eq("id", params.clienteId)
      .eq("empresa_id", params.empresaId);

    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  },

  async obtenerAlertasCxp(empresaId: string): Promise<CxpAlertsSummary> {
    const supabase = createClient();
    const { data } = await supabase
      .from("compras_proveedores")
      .select(
        "id, proveedor_id, folio_ticket_nota, descripcion, monto_saldo_pendiente, fecha_limite_pago, fecha_compra, estatus_pago, proveedores ( nombre_comercial )"
      )
      .eq("empresa_id", empresaId)
      .gt("monto_saldo_pendiente", 0)
      .neq("estatus_pago", "CANCELADO")
      .order("fecha_limite_pago", { ascending: true });

    const mapped: CxpCompraInput[] = (data || []).map((row: any) => ({
      id: row.id,
      proveedorId: row.proveedor_id,
      proveedorNombre: row.proveedores?.nombre_comercial || "Proveedor",
      folioTicket: row.folio_ticket_nota || "S/F",
      descripcion: row.descripcion || "Compra a crédito",
      montoSaldoPendiente: Number(row.monto_saldo_pendiente || 0),
      fechaLimitePago: row.fecha_limite_pago,
      fechaCompra: row.fecha_compra,
    }));

    return computeCxpAlerts(mapped);
  },

  async obtenerMapaCreditoClientes(
    empresaId: string
  ): Promise<
    Map<
      string,
      { credito_habilitado: boolean; limite_credito: number; dias_credito: number }
    >
  > {
    const supabase = createClient();
    const { data } = await supabase
      .from("clientes")
      .select("id, credito_habilitado, limite_credito, dias_credito")
      .eq("empresa_id", empresaId);

    const map = new Map<
      string,
      { credito_habilitado: boolean; limite_credito: number; dias_credito: number }
    >();
    for (const c of data || []) {
      map.set(c.id, {
        credito_habilitado: Boolean(c.credito_habilitado),
        limite_credito: Number(c.limite_credito || 0),
        dias_credito: Number(c.dias_credito ?? 15),
      });
    }
    return map;
  },
};
