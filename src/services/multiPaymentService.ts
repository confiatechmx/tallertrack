import { supabase } from "@/lib/supabase";
import { offlineSyncService } from "@/services/offlineSyncService";
import { localDB } from "@/lib/offline/db";

export type MetodoPagoTipo =
  | "Efectivo"
  | "Tarjeta"
  | "Transferencia"
  | "KueskiPay"
  | "Atrato"
  | "Mercado Pago"
  | "Stripe"
  | "MSI";

export interface PaymentSplitItem {
  id: string;
  metodo: MetodoPagoTipo;
  monto: number;
  montoRecibido?: number;
  cambio?: number;
  referencia?: string;
  detalle?: string;
  cuentaBancariaId?: string;
  cajaFondoId?: string;
  tenantMetodoPagoId?: string;
  comisionMonto?: number;
  montoNeto?: number;
  plazoMsi?: number | null;
  esFiscal?: boolean;
}

export interface RegistrarVentaMultiParams {
  clienteId: string;
  vehiculoId: string;
  vendedorId?: string;
  sucursalId?: string | null;
  items: Array<{
    llanta_id: string;
    cantidad: number;
    precio_unitario: number;
    subtotal: number;
  }>;
  pagos: PaymentSplitItem[];
  serviciosAdicionales?: Array<{
    nombre: string;
    precio: number;
  }>;
}

export interface RegistrarPagosOrdenParams {
  ordenId: string;
  empresaId?: string | null;
  sucursalId?: string | null;
  pagos: PaymentSplitItem[];
}

function formatSplitPagos(pagos: PaymentSplitItem[]) {
  return pagos.map((p) => {
    const monto = Number(p.monto || 0);
    const mappedProveedor = p.metodo === "MSI" ? "Mercado Pago" : p.metodo;
    const baseDetalle = p.detalle?.trim() || "";
    let detalleFinal = baseDetalle || null;
    if (p.metodo === "MSI" && p.plazoMsi) {
      const msiTag = `${p.plazoMsi} MSI`;
      detalleFinal = baseDetalle
        ? baseDetalle.toUpperCase().includes("MSI")
          ? baseDetalle
          : `${baseDetalle} (${msiTag})`
        : `Mercado Pago (${msiTag})`;
    }

    return {
      metodo: p.metodo,
      proveedor_pago: mappedProveedor,
      monto,
      monto_total: monto,
      monto_recibido: Number(p.montoRecibido || p.monto || 0),
      cambio: Number(p.cambio || 0),
      referencia: p.referencia?.trim() || null,
      detalle: detalleFinal,
      metodo_detalle: detalleFinal,
      cuenta_bancaria_id: p.cuentaBancariaId || null,
      caja_fondo_id: p.cajaFondoId || null,
      tenant_metodo_pago_id: p.tenantMetodoPagoId || null,
      comision_monto: Number(p.comisionMonto || 0),
      monto_neto: Number((p.montoNeto ?? p.monto).toFixed(2)),
      plazo_msi: p.plazoMsi || null,
    };
  });
}

export const MultiPaymentService = {
  /**
   * Registra una venta formal de mostrador (POS) con múltiples métodos de pago (Split Payment).
   * Ejecutado atómicamente en Supabase junto con deducción de stock y bitácora en pagos_orden.
   */
  async registrarVentaMultiPago(params: RegistrarVentaMultiParams): Promise<{
    success: boolean;
    cotizacion_id?: string;
    total?: number;
    pagos_registrados?: number;
    error?: string;
    message?: string;
  }> {
    try {
      let cleanVendedorId: string | null =
        params.vendedorId && params.vendedorId !== "admin-demo-id"
          ? params.vendedorId
          : null;
      if (!cleanVendedorId && typeof supabase.auth?.getUser === "function") {
        try {
          const { data: authData } = await supabase.auth.getUser();
          cleanVendedorId = authData?.user?.id || null;
        } catch {
          cleanVendedorId = null;
        }
      }

      const formattedPagos = formatSplitPagos(params.pagos);

      const { data, error } = await supabase.rpc("fn_registrar_venta_multi_pago", {
        p_cliente_id: params.clienteId,
        p_vehiculo_id: params.vehiculoId,
        p_vendedor_id: cleanVendedorId as string,
        p_sucursal_id: params.sucursalId || undefined,
        p_items: params.items,
        p_pagos: formattedPagos,
        p_servicios_adicionales: params.serviciosAdicionales || [],
      });

      if (error) {
        return {
          success: false,
          error: error.code || "DB_ERROR",
          message: error.message || "Error al registrar la venta multi-método",
        };
      }

      return data as any;
    } catch (err: any) {
      return {
        success: false,
        error: "UNEXPECTED_ERROR",
        message: err?.message || "Error inesperado en cobro multi-método",
      };
    }
  },

  /**
   * Registra cobros con múltiples métodos de pago para una Orden de Servicio de taller.
   */
  async registrarPagosOrdenMulti(params: RegistrarPagosOrdenParams): Promise<{
    success: boolean;
    orden_id?: string;
    total_orden?: number;
    nuevo_pagado?: number;
    estatus_pago?: string;
    pagos_registrados?: number;
    error?: string;
    message?: string;
  }> {
    const formattedPagos = formatSplitPagos(params.pagos);

    try {
      // Si estamos sin conexión de antemano o la llamada falla por error de red
      const isNetworkOffline = typeof navigator !== "undefined" && !navigator.onLine;

      if (isNetworkOffline) {
        if (!params.empresaId) {
          return {
            success: false,
            error: "MISSING_TENANT_ID",
            message: "No se pudo identificar tu taller para guardar el pago sin conexión.",
          };
        }
        await offlineSyncService.enqueueMutation({
          empresa_id: params.empresaId,
          sucursal_id: params.sucursalId || null,
          mutation_type: "REGISTRAR_PAGO_ORDEN",
          entity_id: params.ordenId,
          payload: {
            orden_id: params.ordenId,
            sucursal_id: params.sucursalId,
            pagos: formattedPagos,
          },
        });

        // Actualización optimista en IndexedDB
        const cached = await localDB.ordenes_activas.get(params.ordenId);
        const montoTotalPagos = formattedPagos.reduce((acc, p) => acc + (p.monto || 0), 0);
        if (cached) {
          const nuevoPagado = (cached.pagado || 0) + montoTotalPagos;
          const nuevoSaldo = Math.max(0, (cached.total || 0) - nuevoPagado);
          await localDB.ordenes_activas.update(params.ordenId, {
            pagado: nuevoPagado,
            saldo_pendiente: nuevoSaldo,
            estado: nuevoSaldo === 0 ? "Listo para Entrega" : cached.estado,
          });
        }

        return {
          success: true,
          orden_id: params.ordenId,
          message: "Pago registrado localmente en modo contingencia (pendiente de sincronizar)",
        };
      }

      const { data, error } = await supabase.rpc("fn_registrar_pagos_orden_multi", {
        p_orden_id: params.ordenId,
        p_sucursal_id: params.sucursalId || undefined,
        p_pagos: formattedPagos,
      });

      if (error) {
        return {
          success: false,
          error: error.code || "DB_ERROR",
          message: error.message || "Error al registrar pagos de la orden",
        };
      }

      return data as any;
    } catch (err: any) {
      // Si el error fue por falla de red durante la petición en vuelo
      const isFetchErr = err?.message?.includes("fetch") || err?.name === "TypeError";
      if (isFetchErr && params.empresaId) {
        try {
          await offlineSyncService.enqueueMutation({
            empresa_id: params.empresaId,
            sucursal_id: params.sucursalId || null,
            mutation_type: "REGISTRAR_PAGO_ORDEN",
            entity_id: params.ordenId,
            payload: {
              orden_id: params.ordenId,
              sucursal_id: params.sucursalId,
              pagos: formattedPagos,
            },
          });
          return {
            success: true,
            orden_id: params.ordenId,
            message: "Pago respaldado localmente (desconexión detectada)",
          };
        } catch {
          // ignore
        }
      }

      return {
        success: false,
        error: "UNEXPECTED_ERROR",
        message: err?.message || "Error inesperado al registrar pagos",
      };
    }
  },
};
