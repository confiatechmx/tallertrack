import { supabase } from "@/lib/supabase";
import { Database } from "@/types/database.types";
import { addDaysLocal, getLocalDateString, ordenarComprasFIFO } from "@/lib/proveedoresUtils";
import { auditLogService } from "@/services/auditLogService";
import {
  calculateBuyoutReturn,
  type BuyoutReturnResolution,
} from "@/lib/buyoutEngine";
import type {
  DeleteBlockerItem,
  DeleteCheckResult,
  DeleteExecutionResult,
} from "@/types/deletion";

export type Proveedor = Database["public"]["Tables"]["proveedores"]["Row"];
export type ProveedorInsert = Database["public"]["Tables"]["proveedores"]["Insert"];
export type ProveedorUpdate = Database["public"]["Tables"]["proveedores"]["Update"];

export type CompraProveedor = Database["public"]["Tables"]["compras_proveedores"]["Row"];
export type CompraProveedorInsert = Database["public"]["Tables"]["compras_proveedores"]["Insert"];

export type ProveedorAbono = Database["public"]["Tables"]["proveedores_abonos"]["Row"];
export type ProveedorAbonoInsert = Database["public"]["Tables"]["proveedores_abonos"]["Insert"];

export interface AbonoMultiTicketItem {
  compra_id: string;
  monto: number;
  folio_ticket_nota?: string;
}

export interface RegistrarAbonoMultiplesTicketsParams {
  empresa_id: string;
  sucursal_id?: string | null;
  caja_turno_id?: string | null;
  caja_fondo_id?: string | null;
  proveedor_id: string;
  metodo_pago: "EFECTIVO_CAJA" | "TRANSFERENCIA" | "FONDO_RESERVA" | "OTRO";
  referencia?: string | null;
  comprobante_url?: string | null;
  items: AbonoMultiTicketItem[];
  monto_general_adicional?: number;
}

export interface CompraConProveedor extends CompraProveedor {
  proveedor?: {
    id: string;
    nombre_comercial: string;
    telefono: string | null;
    whatsapp: string | null;
    dias_credito: number;
  };
}

export interface AbonoConRelaciones extends ProveedorAbono {
  proveedor?: {
    id: string;
    nombre_comercial: string;
  } | null;
  compra?: {
    id: string;
    folio_ticket_nota: string;
    descripcion: string;
  } | null;
}

export interface DetalleTicketCompra extends CompraProveedor {
  proveedor?: {
    id: string;
    nombre_comercial: string;
    razon_social?: string | null;
    rfc?: string | null;
    categoria?: string | null;
    telefono?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    contacto_nombre?: string | null;
    dias_credito?: number | null;
    saldo_deudor_actual?: number | null;
    limite_credito?: number | null;
  };
  orden?: {
    id: string;
    folio: number;
    estado?: string;
    estatus_pago?: string;
    fecha_ingreso?: string;
    vehiculo?: {
      id?: string;
      marca?: string;
      modelo?: string;
      anio?: number | null;
      placas?: string | null;
      cliente?: {
        id?: string;
        nombre?: string;
        telefono?: string | null;
      };
    };
  } | null;
  refacciones?: Array<{
    id: string;
    nombre: string;
    numero_parte: string | null;
    cantidad: number;
    costo_unitario: number;
    precio_unitario: number;
    subtotal: number;
    garantia_especifica: string | null;
    paquete_operacion?: string | null;
  }>;
  abonos?: Array<{
    id: string;
    monto: number;
    metodo_pago: string;
    referencia: string | null;
    fecha_abono: string;
    comprobante_url: string | null;
  }>;
}

export interface ResumenCxP {
  totalDeudaAcumulada: number;
  proveedoresConDeuda: number;
  comprasVencidas: number;
  comprasPorVencer: number;
}

async function subirArchivoStorage(
  file: File,
  storagePath: string
): Promise<{ publicUrl: string | null; storagePath: string | null; error: string | null }> {
  try {
    const { error: uploadError } = await supabase.storage
      .from("proveedores-evidencias")
      .upload(storagePath, file, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      const fallbackPath = `proveedores/${storagePath}`;
      const { error: fallbackError } = await supabase.storage
        .from("evidencias-taller")
        .upload(fallbackPath, file, {
          cacheControl: "3600",
          upsert: false,
        });

      if (fallbackError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("evidencias-taller")
        .getPublicUrl(fallbackPath);

      return {
        publicUrl: urlData.publicUrl,
        storagePath: fallbackPath,
        error: null,
      };
    }

    const { data: urlData } = supabase.storage
      .from("proveedores-evidencias")
      .getPublicUrl(storagePath);

    return {
      publicUrl: urlData.publicUrl,
      storagePath,
      error: null,
    };
  } catch (err: any) {
    console.error("Error al subir archivo de proveedores:", err);
    return { publicUrl: null, storagePath: null, error: err.message || "Error al subir archivo" };
  }
}

export const ProveedorService = {
  /**
   * Obtiene la lista de proveedores activos para la empresa, opcionalmente filtrados por categoría
   */
  async obtenerProveedores(
    empresaId?: string,
    categoria?: string
  ): Promise<{ data: Proveedor[]; error: string | null }> {
    try {
      let query = supabase
        .from("proveedores")
        .select("*")
        .eq("activo", true)
        .order("nombre_comercial", { ascending: true });

      if (empresaId) {
        query = query.eq("empresa_id", empresaId);
      }

      if (categoria && categoria !== "TODAS") {
        query = query.eq("categoria", categoria);
      }

      const { data, error } = await query;
      if (error) throw error;
      return { data: (data as Proveedor[]) || [], error: null };
    } catch (err: any) {
      console.error("Error al obtener proveedores:", err);
      return { data: [], error: err.message || "Error al consultar catálogo de proveedores" };
    }
  },

  /**
   * Crea un nuevo proveedor
   */
  async crearProveedor(proveedor: ProveedorInsert): Promise<{ data: Proveedor | null; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("proveedores")
        .insert(proveedor)
        .select()
        .single();

      if (error) throw error;
      return { data: data as Proveedor, error: null };
    } catch (err: any) {
      console.error("Error al crear proveedor:", err);
      return { data: null, error: err.message || "Error al dar de alta al proveedor" };
    }
  },

  /**
   * Actualiza los datos de un proveedor
   */
  async actualizarProveedor(id: string, updates: ProveedorUpdate): Promise<{ data: Proveedor | null; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("proveedores")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return { data: data as Proveedor, error: null };
    } catch (err: any) {
      console.error("Error al actualizar proveedor:", err);
      return { data: null, error: err.message || "Error al actualizar proveedor" };
    }
  },

  /**
   * Sube una evidencia (foto de ticket / nota o PDF) al bucket 'proveedores-evidencias'
   */
  async subirEvidenciaCompra(
    file: File,
    empresaId: string,
    proveedorId: string
  ): Promise<{ publicUrl: string | null; storagePath: string | null; error: string | null }> {
    const sanitizedName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const timestamp = Date.now();
    const storagePath = `${empresaId}/${proveedorId}/${timestamp}-${sanitizedName}`;
    return subirArchivoStorage(file, storagePath);
  },

  /**
   * Sube el comprobante de un abono / transferencia SPEI al bucket 'proveedores-evidencias'
   */
  async subirComprobanteAbono(
    file: File,
    empresaId: string,
    proveedorId: string
  ): Promise<{ publicUrl: string | null; storagePath: string | null; error: string | null }> {
    const sanitizedName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const timestamp = Date.now();
    const storagePath = `abonos/${empresaId}/${proveedorId}/${timestamp}-${sanitizedName}`;
    return subirArchivoStorage(file, storagePath);
  },

  /**
   * Registra una compra de refacciones a proveedor (con evidencia, cálculo de garantía y fuente de pago)
   */
  async registrarCompraProveedor(
    compra: CompraProveedorInsert
  ): Promise<{ data: CompraProveedor | null; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("compras_proveedores")
        .insert(compra)
        .select()
        .single();

      if (error) throw error;
      return { data: data as CompraProveedor, error: null };
    } catch (err: any) {
      console.error("Error al registrar compra a proveedor:", err);
      return { data: null, error: err.message || "Error al registrar compra de refacciones" };
    }
  },

  /**
   * Obtiene el historial de compras a proveedores con filtros de garantía, deudas y ordenamiento FIFO
   */
  async obtenerCompras(params?: {
    empresaId?: string;
    proveedorId?: string;
    soloDeudas?: boolean;
    soloGarantiasVigentes?: boolean;
    cajaTurnoId?: string;
    ordenarPor?: "recientes" | "fifo";
    desdeFecha?: string;
    limit?: number;
  }): Promise<{ data: CompraConProveedor[]; error: string | null }> {
    try {
      let query = supabase
        .from("compras_proveedores")
        .select(`
          *,
          proveedor:proveedores (
            id,
            nombre_comercial,
            telefono,
            whatsapp,
            dias_credito
          )
        `);

      if (params?.ordenarPor === "fifo") {
        query = query
          .order("fecha_limite_pago", { ascending: true, nullsFirst: false })
          .order("fecha_compra", { ascending: true })
          .order("created_at", { ascending: true });
      } else {
        query = query.order("created_at", { ascending: false });
      }

      if (params?.empresaId) query = query.eq("empresa_id", params.empresaId);
      if (params?.proveedorId) query = query.eq("proveedor_id", params.proveedorId);
      if (params?.cajaTurnoId) query = query.eq("caja_turno_id", params.cajaTurnoId);
      if (params?.soloDeudas) {
        query = query.gt("monto_saldo_pendiente", 0).neq("estatus_pago", "CANCELADO");
      }
      if (params?.soloGarantiasVigentes) query = query.eq("estatus_garantia", "VIGENTE");
      if (params?.desdeFecha) query = query.gte("fecha_compra", params.desdeFecha);
      if (params?.limit) query = query.limit(params.limit);

      const { data, error } = await query;
      if (error) throw error;

      const list = (data as CompraConProveedor[]) || [];
      return {
        data: params?.ordenarPor === "fifo" ? ordenarComprasFIFO(list) : list,
        error: null,
      };
    } catch (err: any) {
      console.error("Error al consultar compras a proveedores:", err);
      return { data: [], error: err.message || "Error al consultar compras" };
    }
  },

  /**
   * Registra un abono / liquidación a un proveedor
   */
  async registrarAbono(
    abono: ProveedorAbonoInsert
  ): Promise<{ data: ProveedorAbono | null; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("proveedores_abonos")
        .insert(abono)
        .select()
        .single();

      if (error) throw error;
      return { data: data as ProveedorAbono, error: null };
    } catch (err: any) {
      console.error("Error al registrar abono a proveedor:", err);
      return { data: null, error: err.message || "Error al procesar abono" };
    }
  },

  /**
   * Registra el pago / abono a múltiples tickets en una sola transacción atómica vía RPC
   * (con fallback seguro si el RPC aún no está disponible en entornos de prueba).
   */
  async registrarAbonoMultiplesTickets(
    params: RegistrarAbonoMultiplesTicketsParams
  ): Promise<{ success: boolean; abonosCreados: ProveedorAbono[]; error: string | null }> {
    try {
      const {
        empresa_id,
        sucursal_id,
        caja_turno_id,
        caja_fondo_id,
        proveedor_id,
        metodo_pago,
        referencia,
        comprobante_url,
        items,
        monto_general_adicional,
      } = params;

      const itemsLimpios = (items || [])
        .filter((it) => Number(it.monto) > 0)
        .map((it) => ({
          compra_id: it.compra_id,
          monto: Number(Number(it.monto).toFixed(2)),
          folio_ticket_nota: it.folio_ticket_nota || null,
        }));

      const montoAdicionalLimpio =
        monto_general_adicional && monto_general_adicional > 0
          ? Number(Number(monto_general_adicional).toFixed(2))
          : 0;

      // Intentar RPC atómico en Postgres
      if (typeof (supabase as any).rpc === "function") {
        const rpcRes = await (supabase as any).rpc("fn_registrar_abono_multi_ticket", {
          p_empresa_id: empresa_id,
          p_proveedor_id: proveedor_id,
          p_metodo_pago: metodo_pago,
          p_items: itemsLimpios,
          p_monto_general_adicional: montoAdicionalLimpio,
          p_sucursal_id: sucursal_id || null,
          p_caja_turno_id: caja_turno_id || null,
          p_caja_fondo_id: caja_fondo_id || null,
          p_referencia: referencia?.trim() || null,
          p_comprobante_url: comprobante_url || null,
        });

        if (rpcRes && !rpcRes.error && rpcRes.data) {
          const abonosRpc = Array.isArray(rpcRes.data.abonos) ? rpcRes.data.abonos : [];
          return { success: true, abonosCreados: abonosRpc as ProveedorAbono[], error: null };
        }

        if (rpcRes?.error) {
          const code = rpcRes.error.code || "";
          const msg = String(rpcRes.error.message || "");
          const isMissingRpc =
            code === "42883" ||
            code === "PGRST202" ||
            msg.includes("Could not find the function");
          if (!isMissingRpc) {
            throw rpcRes.error;
          }
        }
      }

      // Fallback secuencial (entornos con mocks heredados)
      const abonosCreados: ProveedorAbono[] = [];
      const totalTickets = itemsLimpios.length;

      for (const item of itemsLimpios) {
        let refFinal = referencia?.trim() || "";
        if (totalTickets > 1 && item.folio_ticket_nota) {
          const tag = `(Ticket #${item.folio_ticket_nota})`;
          refFinal = refFinal ? `${refFinal} ${tag}` : tag;
        }

        const payload: ProveedorAbonoInsert = {
          empresa_id,
          sucursal_id: sucursal_id || null,
          caja_turno_id: caja_turno_id || null,
          caja_fondo_id: caja_fondo_id || null,
          proveedor_id,
          compra_id: item.compra_id,
          monto: item.monto,
          metodo_pago,
          referencia: refFinal.trim() || null,
          comprobante_url: comprobante_url || null,
        };

        const { data, error } = await supabase
          .from("proveedores_abonos")
          .insert(payload)
          .select()
          .single();

        if (error) throw error;
        if (data) abonosCreados.push(data as ProveedorAbono);
      }

      if (montoAdicionalLimpio > 0) {
        const payloadGeneral: ProveedorAbonoInsert = {
          empresa_id,
          sucursal_id: sucursal_id || null,
          caja_turno_id: caja_turno_id || null,
          caja_fondo_id: caja_fondo_id || null,
          proveedor_id,
          compra_id: null,
          monto: montoAdicionalLimpio,
          metodo_pago,
          referencia: referencia ? `${referencia} (Abono general)` : "Abono general a cuenta corriente",
          comprobante_url: comprobante_url || null,
        };

        const { data, error } = await supabase
          .from("proveedores_abonos")
          .insert(payloadGeneral)
          .select()
          .single();

        if (error) throw error;
        if (data) abonosCreados.push(data as ProveedorAbono);
      }

      return { success: true, abonosCreados, error: null };
    } catch (err: any) {
      console.error("Error al registrar abonos múltiples a proveedor:", err);
      return { success: false, abonosCreados: [], error: err.message || "Error al procesar el pago" };
    }
  },

  /**
   * Cancela o anula un ticket/compra a proveedor y revierte su saldo pendiente
   */
  async cancelarCompraProveedor(
    compraId: string,
    motivo?: string
  ): Promise<{
    success: boolean;
    saldoRevertido?: number;
    movimientoCajaRevertido?: boolean;
    error: string | null;
  }> {
    try {
      const { data, error } = await supabase.rpc("fn_cancelar_compra_proveedor", {
        p_compra_id: compraId,
        p_motivo: motivo?.trim() || undefined,
      });

      if (error) throw error;
      const saldoRevertido = Number((data as any)?.saldo_revertido || 0);
      const movimientoCajaRevertido = Boolean((data as any)?.movimiento_caja_revertido);
      return { success: true, saldoRevertido, movimientoCajaRevertido, error: null };
    } catch (err: any) {
      console.error("Error al cancelar compra a proveedor:", err);
      return { success: false, error: err.message || "Error al cancelar ticket" };
    }
  },

  /**
   * Edita un comprobante de compra de proveedor de forma atómica vía fn_editar_compra_proveedor,
   * sincroniza las refacciones vinculadas/desvinculadas (recalculando costo_unitario prorrateado)
   * y deja rastro en audit_logs.
   */
  async editarCompraProveedor(params: {
    compraId: string;
    folioTicketNota: string;
    descripcion: string;
    montoCosto: number;
    mesesGarantia: number;
    fechaVencimientoGarantia: string;
    evidenciaUrl?: string | null;
    evidenciaStoragePath?: string | null;
    evidenciaTipo?: "IMAGE" | "PDF" | "OTHER" | null;
    motivo?: string | null;
    refaccionIdsVinculadas?: string[];
    refaccionIdsDesvinculadas?: string[];
  }): Promise<{
    success: boolean;
    data: any | null;
    error: string | null;
  }> {
    try {
      const { data: rpcRes, error: rpcErr } = await (supabase.rpc as any)(
        "fn_editar_compra_proveedor",
        {
          p_compra_id: params.compraId,
          p_folio_ticket_nota: params.folioTicketNota.trim(),
          p_descripcion: params.descripcion.trim(),
          p_monto_costo: Number(params.montoCosto.toFixed(2)),
          p_meses_garantia: params.mesesGarantia,
          p_fecha_vencimiento_garantia: params.fechaVencimientoGarantia,
          p_evidencia_url: params.evidenciaUrl ?? null,
          p_evidencia_storage_path: params.evidenciaStoragePath ?? null,
          p_evidencia_tipo: params.evidenciaTipo ?? null,
          p_motivo: params.motivo?.trim() || null,
        }
      );

      if (rpcErr) throw rpcErr;

      // 1. Desvincular refacciones desmarcadas
      if (params.refaccionIdsDesvinculadas && params.refaccionIdsDesvinculadas.length > 0) {
        await supabase
          .from("orden_servicio_refacciones")
          .update({
            compra_proveedor_id: null,
            folio_ticket_nota: null,
          })
          .in("id", params.refaccionIdsDesvinculadas)
          .eq("compra_proveedor_id", params.compraId);
      }

      // 2. Obtener fila actualizada de compras_proveedores (con relación proveedor)
      const { data: updatedCompra, error: fetchErr } = await supabase
        .from("compras_proveedores")
        .select("*, proveedores(nombre_comercial)")
        .eq("id", params.compraId)
        .single();

      if (fetchErr || !updatedCompra) {
        throw fetchErr || new Error("No se pudo leer el comprobante actualizado.");
      }

      // 3. Vincular y recalcular costo_unitario prorrateado de refacciones marcadas
      if (params.refaccionIdsVinculadas && params.refaccionIdsVinculadas.length > 0) {
        await this.vincularRefaccionesATicket(
          {
            id: updatedCompra.id,
            proveedor_id: updatedCompra.proveedor_id,
            folio_ticket_nota: updatedCompra.folio_ticket_nota,
            fuente_pago: updatedCompra.fuente_pago,
            evidencia_url: updatedCompra.evidencia_url,
            meses_garantia: updatedCompra.meses_garantia,
            monto_costo: Number(updatedCompra.monto_costo || 0),
          },
          params.refaccionIdsVinculadas
        );
      }

      // 4. Registrar diff explícito en audit_logs
      const montoAnt = Number((rpcRes as any)?.monto_anterior ?? 0);
      const montoNew = Number((rpcRes as any)?.monto_nuevo ?? params.montoCosto);
      const folioAnt = String((rpcRes as any)?.folio_anterior || "");
      const folioNew = String((rpcRes as any)?.folio_nuevo || params.folioTicketNota);
      const diffParts: string[] = [];
      if (Math.abs(montoAnt - montoNew) > 0.009) {
        diffParts.push(`Monto: $${montoAnt.toFixed(2)} → $${montoNew.toFixed(2)}`);
      }
      if (folioAnt !== folioNew) {
        diffParts.push(`Folio: #${folioAnt} → #${folioNew}`);
      }
      if (params.motivo?.trim()) {
        diffParts.push(`Motivo: ${params.motivo.trim()}`);
      }

      auditLogService
        .logCustomEvent({
          entityType: "compras_proveedores",
          entityId: params.compraId,
          action: "UPDATE",
          severity: Math.abs(montoAnt - montoNew) > 0.009 ? "WARNING" : "INFO",
          summary: `Edición de ticket #${folioNew}${diffParts.length > 0 ? ` (${diffParts.join(" | ")})` : ""}`,
        })
        .catch(() => {});

      return { success: true, data: updatedCompra, error: null };
    } catch (err: any) {
      console.error("Error al editar compra a proveedor:", err);
      return {
        success: false,
        data: null,
        error: err.message || "Error al actualizar comprobante",
      };
    }
  },

  /**
   * Obtiene la lista de abonos realizados a proveedores
   */
  async obtenerAbonos(params?: {
    empresaId?: string;
    proveedorId?: string;
    desdeFecha?: string;
    limit?: number;
  }): Promise<{ data: AbonoConRelaciones[]; error: string | null }> {
    try {
      let query = supabase
        .from("proveedores_abonos")
        .select(`
          *,
          proveedor:proveedores (
            id,
            nombre_comercial
          ),
          compra:compras_proveedores (
            id,
            folio_ticket_nota,
            descripcion
          )
        `)
        .order("fecha_abono", { ascending: false });

      if (params?.empresaId) query = query.eq("empresa_id", params.empresaId);
      if (params?.proveedorId) query = query.eq("proveedor_id", params.proveedorId);
      if (params?.desdeFecha) query = query.gte("fecha_abono", params.desdeFecha);
      if (params?.limit) query = query.limit(params.limit);

      const { data, error } = await query;
      if (error) throw error;
      return { data: (data as unknown as AbonoConRelaciones[]) || [], error: null };
    } catch (err: any) {
      console.error("Error al obtener abonos de proveedores:", err);
      return { data: [], error: err.message || "Error al consultar abonos" };
    }
  },

  /**
   * Actualiza el estatus de garantía de una compra
   */
  async actualizarEstatusGarantia(
    compraId: string,
    estatusGarantia: "VIGENTE" | "EXPIRADA" | "EN_RECLAMACION" | "APLICADA" | "RECHAZADA",
    notasGarantia?: string
  ): Promise<{ success: boolean; error: string | null }> {
    try {
      const updates: any = {
        estatus_garantia: estatusGarantia,
        updated_at: new Date().toISOString(),
      };
      if (notasGarantia !== undefined) {
        updates.notas_garantia = notasGarantia;
      }

      const { error } = await supabase
        .from("compras_proveedores")
        .update(updates)
        .eq("id", compraId);

      if (error) throw error;
      return { success: true, error: null };
    } catch (err: any) {
      console.error("Error al actualizar garantía:", err);
      return { success: false, error: err.message || "Error al actualizar estatus de garantía" };
    }
  },

  /**
   * Obtiene las compras / tickets de proveedor registrados para una orden de trabajo específica
   */
  async obtenerComprasPorOrden(
    ordenServicioId: string
  ): Promise<{ data: any[]; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("compras_proveedores")
        .select(`
          *,
          proveedores (
            id,
            nombre_comercial,
            telefono,
            whatsapp,
            dias_credito
          )
        `)
        .eq("orden_servicio_id", ordenServicioId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      const activas = (data || []).filter((c: any) => c.estatus_pago !== "CANCELADO");
      return { data: activas, error: null };
    } catch (err: any) {
      console.error("Error al obtener compras de la orden:", err);
      return { data: [], error: err.message || "Error al consultar compras de la orden" };
    }
  },

  /**
   * Vincula en bloque múltiples refacciones a un ticket de compra de proveedor
   */
  async vincularRefaccionesATicket(
    compra: {
      id: string;
      proveedor_id?: string;
      folio_ticket_nota: string;
      fuente_pago?: string;
      evidencia_url?: string | null;
      meses_garantia?: number;
      monto_costo?: number;
    },
    refaccionIds: string[]
  ): Promise<{ success: boolean; error: string | null }> {
    if (!compra?.id || !refaccionIds || refaccionIds.length === 0) {
      return { success: true, error: null };
    }
    try {
      const updatePayload: Record<string, any> = {
        compra_proveedor_id: compra.id,
        folio_ticket_nota: compra.folio_ticket_nota,
        garantia_especifica: `${compra.meses_garantia || 1} meses - Nota #${compra.folio_ticket_nota}`,
      };
      if (compra.proveedor_id) updatePayload.proveedor_id = compra.proveedor_id;
      if (compra.fuente_pago) updatePayload.fuente_pago = compra.fuente_pago;
      if (compra.evidencia_url) updatePayload.evidencia_url = compra.evidencia_url;

      const { error } = await supabase
        .from("orden_servicio_refacciones")
        .update(updatePayload)
        .in("id", refaccionIds);

      if (error) throw error;

      // Si las refacciones vinculadas tenían costo_unitario = 0 y el ticket tiene monto_costo > 0, prorratear costo real
      const ticketCost = Number(compra.monto_costo || 0);
      if (ticketCost > 0) {
        const { data: linkedParts } = await supabase
          .from("orden_servicio_refacciones")
          .select("id, cantidad, costo_unitario, precio_unitario, subtotal")
          .in("id", refaccionIds);

        const sinCosto = (linkedParts || []).filter((p: any) => Number(p.costo_unitario || 0) <= 0);
        if (sinCosto.length > 0 && sinCosto.length === (linkedParts || []).length) {
          const totalVenta = sinCosto.reduce(
            (acc: number, p: any) => acc + Number(p.subtotal ?? Number(p.cantidad || 1) * Number(p.precio_unitario || 0)),
            0
          );
          for (const p of sinCosto) {
            const qty = Math.max(1, Number(p.cantidad || 1));
            const partVenta = Number(p.subtotal ?? qty * Number(p.precio_unitario || 0));
            const partTotalCost =
              totalVenta > 0
                ? (partVenta / totalVenta) * ticketCost
                : ticketCost / sinCosto.length;
            const unitCost = Math.round((partTotalCost / qty) * 100) / 100;
            await supabase
              .from("orden_servicio_refacciones")
              .update({ costo_unitario: unitCost })
              .eq("id", p.id);
          }
        }
      }

      return { success: true, error: null };
    } catch (err: any) {
      console.error("Error al vincular refacciones a ticket:", err);
      return { success: false, error: err.message || "Error al vincular refacciones" };
    }
  },

  /**
   * Obtiene el resumen de cuentas por pagar (CxP) con fechas locales y sin compras canceladas
   */
  async obtenerResumenCxP(empresaId: string): Promise<ResumenCxP> {
    try {
      const today = getLocalDateString();
      const nextWeek = addDaysLocal(today, 7);

      const [provRes, pendientesRes] = await Promise.all([
        supabase
          .from("proveedores")
          .select("saldo_deudor_actual")
          .eq("empresa_id", empresaId)
          .eq("activo", true)
          .gt("saldo_deudor_actual", 0),
        supabase
          .from("compras_proveedores")
          .select("id, fecha_limite_pago")
          .eq("empresa_id", empresaId)
          .gt("monto_saldo_pendiente", 0)
          .neq("estatus_pago", "CANCELADO"),
      ]);

      if (provRes.error) throw provRes.error;

      const totalDeuda = (provRes.data || []).reduce(
        (acc, p) => acc + Number(p.saldo_deudor_actual || 0),
        0
      );
      const proveedoresConDeuda = (provRes.data || []).length;

      let comprasVencidas = 0;
      let comprasPorVencer = 0;
      for (const c of pendientesRes.data || []) {
        if (!c.fecha_limite_pago) continue;
        if (c.fecha_limite_pago < today) {
          comprasVencidas += 1;
        } else if (c.fecha_limite_pago <= nextWeek) {
          comprasPorVencer += 1;
        }
      }

      return {
        totalDeudaAcumulada: Number(totalDeuda.toFixed(2)),
        proveedoresConDeuda,
        comprasVencidas,
        comprasPorVencer,
      };
    } catch (err) {
      console.error("Error al obtener resumen de CxP:", err);
      return {
        totalDeudaAcumulada: 0,
        proveedoresConDeuda: 0,
        comprasVencidas: 0,
        comprasPorVencer: 0,
      };
    }
  },

  /**
   * Obtiene el detalle integral de un ticket de compra a proveedor,
   * consultando en paralelo orden vinculada, refacciones y abonos aplicados
   */
  async obtenerDetalleCompra(
    compraId: string
  ): Promise<{ data: DetalleTicketCompra | null; error: string | null }> {
    try {
      const { data: compra, error } = await supabase
        .from("compras_proveedores")
        .select(`
          *,
          proveedor:proveedores (
            id,
            nombre_comercial,
            razon_social,
            rfc,
            categoria,
            telefono,
            whatsapp,
            email,
            contacto_nombre,
            dias_credito,
            saldo_deudor_actual,
            limite_credito
          )
        `)
        .eq("id", compraId)
        .single();

      if (error) throw error;
      if (!compra) return { data: null, error: "Ticket no encontrado" };

      const ordenPromise = compra.orden_servicio_id
        ? supabase
            .from("ordenes_servicio")
            .select(`
              id,
              folio,
              estado,
              estatus_pago,
              fecha_ingreso,
              vehiculos (
                id,
                marca,
                modelo,
                anio,
                placas,
                clientes (
                  id,
                  nombre,
                  telefono
                )
              )
            `)
            .eq("id", compra.orden_servicio_id)
            .maybeSingle()
        : Promise.resolve({ data: null });

      const refaccionesPromise = supabase
        .from("orden_servicio_refacciones")
        .select("id, nombre, numero_parte, cantidad, costo_unitario, precio_unitario, subtotal, garantia_especifica, paquete_operacion")
        .eq("compra_proveedor_id", compraId);

      const abonosPromise = supabase
        .from("proveedores_abonos")
        .select("id, monto, metodo_pago, referencia, fecha_abono, comprobante_url")
        .eq("compra_id", compraId)
        .order("fecha_abono", { ascending: false });

      const [ordRes, refRes, abonosRes] = await Promise.all([
        ordenPromise,
        refaccionesPromise,
        abonosPromise,
      ]);

      let ordenDetalle: any = null;
      if (ordRes.data) {
        const ordData: any = ordRes.data;
        const veh = ordData.vehiculos;
        ordenDetalle = {
          id: ordData.id,
          folio: ordData.folio,
          estado: ordData.estado,
          estatus_pago: ordData.estatus_pago,
          fecha_ingreso: ordData.fecha_ingreso,
          vehiculo: veh
            ? {
                id: veh.id,
                marca: veh.marca,
                modelo: veh.modelo,
                anio: veh.anio,
                placas: veh.placas,
                cliente: veh.clientes
                  ? {
                      id: veh.clientes.id,
                      nombre: veh.clientes.nombre,
                      telefono: veh.clientes.telefono,
                    }
                  : undefined,
              }
            : undefined,
        };
      }

      let refaccionesData = refRes.data;
      if ((!refaccionesData || refaccionesData.length === 0) && compra.orden_servicio_id && compra.folio_ticket_nota) {
        const { data: fallbackRefacciones } = await supabase
          .from("orden_servicio_refacciones")
          .select("id, nombre, numero_parte, cantidad, costo_unitario, precio_unitario, subtotal, garantia_especifica, paquete_operacion")
          .eq("orden_servicio_id", compra.orden_servicio_id)
          .eq("folio_ticket_nota", compra.folio_ticket_nota);

        if (fallbackRefacciones && fallbackRefacciones.length > 0) {
          refaccionesData = fallbackRefacciones;
        }
      }

      const resultado: DetalleTicketCompra = {
        ...(compra as any),
        orden: ordenDetalle,
        refacciones: refaccionesData || [],
        abonos: abonosRes.data || [],
      };

      return { data: resultado, error: null };
    } catch (err: any) {
      console.error("Error al obtener detalle de compra a proveedor:", err);
      return { data: null, error: err.message || "Error al obtener detalle del ticket" };
    }
  },

  /**
   * Adjunta o reemplaza la evidencia (foto/PDF) de un ticket existente
   */
  async adjuntarEvidenciaCompra(
    compraId: string,
    file: File,
    empresaId: string,
    proveedorId: string
  ): Promise<{ publicUrl: string | null; error: string | null }> {
    try {
      const uploadRes = await this.subirEvidenciaCompra(file, empresaId, proveedorId);
      if (uploadRes.error || !uploadRes.publicUrl) {
        throw new Error(uploadRes.error || "No se pudo subir el comprobante digital");
      }

      const { error: updateError } = await supabase
        .from("compras_proveedores")
        .update({
          evidencia_url: uploadRes.publicUrl,
          evidencia_storage_path: uploadRes.storagePath,
          evidencia_tipo: file.type.includes("pdf") ? "PDF" : "IMAGE",
          updated_at: new Date().toISOString(),
        })
        .eq("id", compraId);

      if (updateError) throw updateError;

      return { publicUrl: uploadRes.publicUrl, error: null };
    } catch (err: any) {
      console.error("Error al adjuntar evidencia a ticket:", err);
      return { publicUrl: null, error: err.message || "Error al adjuntar evidencia" };
    }
  },

  /**
   * Verifica saldo deudor y dependencias (compras, abonos, refacciones en órdenes) antes de eliminar un proveedor.
   * Falla de forma segura (canDelete: false) si ocurre cualquier error de consulta.
   */
  async verificarEliminacionProveedor(
    proveedorId: string,
    empresaId?: string
  ): Promise<DeleteCheckResult> {
    try {
      let provQuery = supabase
        .from("proveedores")
        .select("id, nombre_comercial, saldo_deudor_actual")
        .eq("id", proveedorId);
      if (empresaId) provQuery = provQuery.eq("empresa_id", empresaId);

      let comprasQuery = supabase
        .from("compras_proveedores")
        .select("id", { count: "exact", head: true })
        .eq("proveedor_id", proveedorId);
      if (empresaId) comprasQuery = comprasQuery.eq("empresa_id", empresaId);

      let abonosQuery = supabase
        .from("proveedores_abonos")
        .select("id", { count: "exact", head: true })
        .eq("proveedor_id", proveedorId);
      if (empresaId) abonosQuery = abonosQuery.eq("empresa_id", empresaId);

      let refaccionesQuery = supabase
        .from("orden_servicio_refacciones")
        .select("id", { count: "exact", head: true })
        .eq("proveedor_id", proveedorId);
      if (empresaId) refaccionesQuery = refaccionesQuery.eq("empresa_id", empresaId);

      const [provRes, comprasRes, abonosRes, refaccionesRes] = await Promise.all([
        provQuery.maybeSingle(),
        comprasQuery,
        abonosQuery,
        refaccionesQuery,
      ]);

      const queryError =
        provRes.error ||
        comprasRes.error ||
        abonosRes.error ||
        refaccionesRes.error;

      if (queryError) {
        console.error("Error al verificar historial del proveedor:", queryError);
        return {
          canDelete: false,
          blockers: [],
          error:
            "No se pudo verificar el historial asociado del proveedor. Intenta nuevamente.",
        };
      }

      const blockers: DeleteBlockerItem[] = [];
      const saldoDeudor = Number((provRes.data as any)?.saldo_deudor_actual || 0);
      if (saldoDeudor > 0) {
        blockers.push({
          key: "saldo_deudor",
          label: `Saldo deudor pendiente ($${saldoDeudor.toLocaleString("es-MX", {
            minimumFractionDigits: 2,
          })})`,
          detail: "El proveedor aún tiene saldo pendiente en cuentas por pagar.",
        });
      }

      const comprasCount = comprasRes.count ?? 0;
      if (comprasCount > 0) {
        blockers.push({
          key: "compras_proveedores",
          count: comprasCount,
          label: `${comprasCount} ${
            comprasCount === 1
              ? "compra / ticket registrado"
              : "compras / tickets registrados"
          }`,
          detail: "Tiene compras, facturas o garantías registradas en el historial.",
        });
      }

      const abonosCount = abonosRes.count ?? 0;
      if (abonosCount > 0) {
        blockers.push({
          key: "proveedores_abonos",
          count: abonosCount,
          label: `${abonosCount} ${
            abonosCount === 1
              ? "abono / pago registrado"
              : "abonos / pagos registrados"
          }`,
          detail: "Tiene pagos o abonos vinculados en cuentas por pagar y caja.",
        });
      }

      const refaccionesCount = refaccionesRes.count ?? 0;
      if (refaccionesCount > 0) {
        blockers.push({
          key: "orden_servicio_refacciones",
          count: refaccionesCount,
          label: `${refaccionesCount} ${
            refaccionesCount === 1
              ? "refacción vinculada en órdenes de servicio"
              : "refacciones vinculadas en órdenes de servicio"
          }`,
          detail: "Está referenciado como proveedor de refacciones en órdenes del taller.",
        });
      }

      return {
        canDelete: blockers.length === 0,
        blockers,
        warnings: [],
        error: null,
      };
    } catch (err: any) {
      console.error("Error inesperado verificando eliminación de proveedor:", err);
      return {
        canDelete: false,
        blockers: [],
        error:
          err?.message ||
          "No se pudo verificar el historial asociado del proveedor. Intenta nuevamente.",
      };
    }
  },

  /**
   * Elimina un proveedor solo si no tiene saldo deudor, compras, abonos ni refacciones vinculadas.
   */
  async eliminarProveedor(params: {
    proveedorId: string;
    empresaId?: string;
    nombre?: string;
  }): Promise<DeleteExecutionResult> {
    const { proveedorId, empresaId, nombre } = params;

    const check = await this.verificarEliminacionProveedor(proveedorId, empresaId);
    if (check.error) {
      return { success: false, error: check.error };
    }
    if (!check.canDelete) {
      return {
        success: false,
        blockers: check.blockers,
        error: "Este proveedor tiene registros asociados y no puede eliminarse.",
      };
    }

    try {
      let deleteQuery = supabase
        .from("proveedores")
        .delete()
        .eq("id", proveedorId);
      if (empresaId) {
        deleteQuery = deleteQuery.eq("empresa_id", empresaId);
      }

      const { error } = await deleteQuery;
      if (error) {
        if (error.code === "23503") {
          return {
            success: false,
            error:
              "No se puede eliminar este proveedor porque tiene compras, abonos o refacciones asociadas.",
          };
        }
        return {
          success: false,
          error: error.message || "No se pudo eliminar el proveedor.",
        };
      }

      auditLogService
        .logCustomEvent({
          entityType: "proveedores",
          entityId: proveedorId,
          action: "DELETE",
          severity: "WARNING",
          summary: `Eliminó al proveedor "${nombre || proveedorId}"`,
        })
        .catch(() => {});

      return { success: true, error: null };
    } catch (err: any) {
      console.error("Error al eliminar proveedor:", err);
      return {
        success: false,
        error: err?.message || "No se pudo eliminar el proveedor.",
      };
    }
  },

  /**
   * Registra una devolución parcial o total de un buyout/refacción a refaccionaria,
   * ajustando de manera coordinada:
   * 1. Partida en `orden_servicio_refacciones` (reduce cantidad o elimina si es total).
   * 2. Ticket en `compras_proveedores` y saldo deudor en `proveedores` (CxP o Nota de Crédito).
   * 3. Movimiento de reintegro en `caja_movimientos` si fue pagado de contado y devuelven efectivo (para cuadrar Corte Z).
   * 4. Trazabilidad en `audit_logs`.
   */
  async registrarDevolucionBuyout(params: {
    empresaId: string;
    sucursalId?: string | null;
    ordenServicioId: string;
    ordenFolio?: number;
    refaccionId: string;
    nombrePieza: string;
    cantidadActual: number;
    cantidadDevuelta: number;
    costoUnitario: number;
    precioUnitario: number;
    compraProveedorId?: string | null;
    proveedorId?: string | null;
    proveedorNombre?: string | null;
    resolucion: BuyoutReturnResolution;
    motivo: string;
    folioNotaCredito?: string | null;
    cajaTurnoId?: string | null;
    usuarioId?: string | null;
  }): Promise<{
    success: boolean;
    tipo?: "PARCIAL" | "TOTAL";
    montoCostoDevuelto?: number;
    montoReintegroCaja?: number;
    deltaReduccionDeudaCxP?: number;
    error: string | null;
  }> {
    try {
      let compraRow: CompraProveedor | null = null;
      if (params.compraProveedorId) {
        const { data: cData, error: cErr } = await supabase
          .from("compras_proveedores")
          .select("*")
          .eq("id", params.compraProveedorId)
          .single();
        if (!cErr && cData) {
          compraRow = cData as CompraProveedor;
        }
      }

      const calc = calculateBuyoutReturn({
        cantidadActual: params.cantidadActual,
        cantidadDevuelta: params.cantidadDevuelta,
        costoUnitario: params.costoUnitario,
        precioUnitario: params.precioUnitario,
        compraMontoCosto: compraRow ? Number(compraRow.monto_costo || 0) : undefined,
        compraSaldoPendiente: compraRow ? Number(compraRow.monto_saldo_pendiente || 0) : 0,
        fuentePago: compraRow?.fuente_pago ?? null,
        resolucion: params.resolucion,
      });

      if (!calc.isValid) {
        return { success: false, error: calc.validationError || "Datos de devolución inválidos." };
      }

      // 1. Actualizar o eliminar partida en orden_servicio_refacciones
      if (calc.tipo === "TOTAL") {
        const { error: delErr } = await supabase
          .from("orden_servicio_refacciones")
          .delete()
          .eq("id", params.refaccionId);
        if (delErr) throw delErr;
      } else {
        const { error: updRefErr } = await supabase
          .from("orden_servicio_refacciones")
          .update({
            cantidad: calc.cantidadRestante,
            subtotal: calc.nuevoSubtotalOrden,
          })
          .eq("id", params.refaccionId);
        if (updRefErr) throw updRefErr;
      }

      const fechaStr = new Date().toLocaleDateString("es-MX");
      const notaResumen = `[Devolución ${calc.tipo} ${fechaStr}] ${calc.cantidadDevuelta} pza(s) "${params.nombrePieza}" ($${calc.montoCostoDevuelto.toFixed(2)}) · ${params.resolucion}${params.folioNotaCredito ? ` · Folio NC: ${params.folioNotaCredito}` : ""} · Motivo: ${params.motivo.trim()}`;

      // 2. Ajustar compra en compras_proveedores y deuda CxP del proveedor
      if (compraRow) {
        const notasPrevias = compraRow.notas_garantia ? `${compraRow.notas_garantia}\n` : "";
        const nuevasNotas = `${notasPrevias}${notaResumen}`;

        if (calc.nuevoCostoCompra <= 0 && params.resolucion === "AJUSTE_CXP") {
          // Devolución total sobre compra a crédito: intentar RPC canónica primero
          const cancelRes = await this.cancelarCompraProveedor(compraRow.id, notaResumen);
          if (!cancelRes.success) {
            // Fallback directo si la RPC no aplica
            const { error: updCompraErr } = await supabase
              .from("compras_proveedores")
              .update({
                monto_costo: 0,
                monto_saldo_pendiente: 0,
                estatus_pago: "CANCELADO",
                notas_garantia: nuevasNotas,
                updated_at: new Date().toISOString(),
              })
              .eq("id", compraRow.id);
            if (updCompraErr) throw updCompraErr;

            // Descontar deuda del proveedor también en la ruta fallback
            const targetProveedorId = compraRow.proveedor_id || params.proveedorId;
            if (calc.deltaReduccionDeudaCxP > 0 && targetProveedorId) {
              const { data: provData } = await supabase
                .from("proveedores")
                .select("saldo_deudor_actual")
                .eq("id", targetProveedorId)
                .single();
              if (provData) {
                const nuevoSaldoProv = Math.max(
                  0,
                  Math.round((Number(provData.saldo_deudor_actual || 0) - calc.deltaReduccionDeudaCxP) * 100) / 100
                );
                await supabase
                  .from("proveedores")
                  .update({
                    saldo_deudor_actual: nuevoSaldoProv,
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", targetProveedorId);
              }
            }
          }
        } else {
          const { error: updCompraErr } = await supabase
            .from("compras_proveedores")
            .update({
              monto_costo: calc.nuevoCostoCompra,
              monto_saldo_pendiente: calc.nuevoSaldoPendienteCxP,
              estatus_pago: calc.nuevoEstatusCompra,
              notas_garantia: nuevasNotas,
              updated_at: new Date().toISOString(),
            })
            .eq("id", compraRow.id);
          if (updCompraErr) throw updCompraErr;

          // Ajustar saldo_deudor_actual en proveedores si hubo reducción de CxP
          const targetProveedorId = compraRow.proveedor_id || params.proveedorId;
          if (calc.deltaReduccionDeudaCxP > 0 && targetProveedorId) {
            const { data: provData } = await supabase
              .from("proveedores")
              .select("saldo_deudor_actual")
              .eq("id", targetProveedorId)
              .single();
            if (provData) {
              const nuevoSaldoProv = Math.max(
                0,
                Math.round((Number(provData.saldo_deudor_actual || 0) - calc.deltaReduccionDeudaCxP) * 100) / 100
              );
              await supabase
                .from("proveedores")
                .update({
                  saldo_deudor_actual: nuevoSaldoProv,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", targetProveedorId);
            }
          }
        }
      }

      // 3. Si la refaccionaria devolvió efectivo a caja chica, registrar Ingreso Extra en Corte Z
      if (calc.montoReintegroCaja > 0) {
        let turnoActivoId = params.cajaTurnoId || null;
        if (!turnoActivoId) {
          let turnoQuery = supabase
            .from("caja_turnos")
            .select("id")
            .eq("empresa_id", params.empresaId)
            .eq("estado", "ABIERTO");
          if (params.sucursalId) {
            turnoQuery = turnoQuery.eq("sucursal_id", params.sucursalId);
          }
          const { data: turnoAbierto } = await turnoQuery
            .order("fecha_apertura", { ascending: false })
            .limit(1)
            .maybeSingle();
          turnoActivoId = turnoAbierto?.id || null;
        }

        const { error: movErr } = await supabase.from("caja_movimientos").insert({
          empresa_id: params.empresaId,
          sucursal_id: params.sucursalId || null,
          caja_turno_id: turnoActivoId,
          tipo: "Ingreso Extra",
          monto: calc.montoReintegroCaja,
          metodo: "Efectivo",
          categoria: "Devolución Proveedor",
          concepto: `Devolución refaccionaria (${calc.tipo}): ${params.nombrePieza} x${calc.cantidadDevuelta} · ${params.proveedorNombre || "Proveedor"}${params.ordenFolio ? ` (OS #${params.ordenFolio})` : ""}`,
          responsable: params.proveedorNombre || "Refaccionaria",
        });

        if (movErr) {
          throw new Error(
            `La pieza se ajustó pero no se pudo registrar el reintegro de $${calc.montoReintegroCaja} en Caja Chica: ${movErr.message}`
          );
        }
      }

      // 4. Registrar en auditoría
      auditLogService
        .logCustomEvent({
          entityType: "compras_proveedores",
          entityId: params.compraProveedorId || params.refaccionId,
          action: "UPDATE",
          severity: "INFO",
          summary: notaResumen,
        })
        .catch(() => {});

      return {
        success: true,
        tipo: calc.tipo,
        montoCostoDevuelto: calc.montoCostoDevuelto,
        montoReintegroCaja: calc.montoReintegroCaja,
        deltaReduccionDeudaCxP: calc.deltaReduccionDeudaCxP,
        error: null,
      };
    } catch (err: any) {
      console.error("Error al registrar devolución de buyout:", err);
      return {
        success: false,
        error: err?.message || "No se pudo registrar la devolución a proveedor.",
      };
    }
  },
};
