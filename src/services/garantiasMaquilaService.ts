import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import {
  evaluateGarantiaPolicy,
  type CausaGarantia,
  type MaquilaEstatus,
} from "@/lib/garantiasMaquilaEngine";
import { auditLogService } from "@/services/auditLogService";

export type OrdenMaquila = Database["public"]["Tables"]["ordenes_maquila_externa"]["Row"];

export interface GarantiaRelacionada {
  id: string;
  folio: number;
  estado: string;
  causa_garantia: string | null;
  notas_garantia: string | null;
  fecha_ingreso: string;
  descuento_comision_garantia_mxn: number;
}

export const GarantiasMaquilaService = {
  async abrirOrdenGarantia(params: {
    empresaId: string;
    sucursalId?: string | null;
    ordenOrigenId: string;
    ordenOrigenFolio?: number;
    vehiculoId: string;
    clienteId?: string | null;
    kilometrajeIngreso?: number | null;
    nivelGasolina?: string | null;
    causa: CausaGarantia;
    mecanicoResponsableId?: string | null;
    descuentoComisionMxn?: number;
    motivo: string;
    compraProveedorIdAReclamar?: string | null;
  }): Promise<{
    success: boolean;
    nuevaOrdenId?: string;
    nuevaOrdenFolio?: number;
    error: string | null;
  }> {
    const supabase = createClient();
    const policy = evaluateGarantiaPolicy(params.causa, params.descuentoComisionMxn || 0);

    const { data: nuevaOrden, error: ordErr } = await supabase
      .from("ordenes_servicio")
      .insert({
        empresa_id: params.empresaId,
        sucursal_id: params.sucursalId || null,
        vehiculo_id: params.vehiculoId,
        cliente_id: params.clienteId || null,
        kilometraje_ingreso: Math.max(0, Math.round(Number(params.kilometrajeIngreso) || 0)),
        nivel_gasolina: params.nivelGasolina?.trim() || "No Aplica",
        estado: "Citas del Día",
        estatus_pago: policy.estatusPagoInicial,
        es_garantia: true,
        orden_origen_id: params.ordenOrigenId,
        causa_garantia: params.causa,
        mecanico_responsable_garantia_id: params.mecanicoResponsableId || null,
        mecanico_id: params.mecanicoResponsableId || null,
        descuento_comision_garantia_mxn: policy.afectaComisionMecanico
          ? Math.max(0, Number(params.descuentoComisionMxn) || 0)
          : 0,
        notas_garantia: params.motivo.trim(),
        problema_reportado: `[GARANTÍA · ${policy.label}] Ref. OS #${params.ordenOrigenFolio ? 1000 + params.ordenOrigenFolio : params.ordenOrigenId.slice(0, 6)} — ${params.motivo.trim()}`,
      })
      .select("id, folio")
      .single();

    if (ordErr || !nuevaOrden) {
      return {
        success: false,
        error: ordErr?.message || "No se pudo abrir la orden de garantía.",
      };
    }

    // Si es falla de pieza y se seleccionó un ticket de proveedor, pasar a EN_RECLAMACION
    if (policy.reclamarAProveedor && params.compraProveedorIdAReclamar) {
      const fecha = new Date().toLocaleDateString("es-MX");
      const { data: existingCompra } = await supabase
        .from("compras_proveedores")
        .select("notas_garantia")
        .eq("id", params.compraProveedorIdAReclamar)
        .eq("empresa_id", params.empresaId)
        .maybeSingle();

      const prevNotas = existingCompra?.notas_garantia ? `${existingCompra.notas_garantia}\n` : "";
      await supabase
        .from("compras_proveedores")
        .update({
          estatus_garantia: "EN_RECLAMACION",
          notas_garantia: `${prevNotas}[Reclamo ${fecha} · OS Garantía #${1000 + Number(nuevaOrden.folio || 0)}] ${params.motivo.trim()}`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", params.compraProveedorIdAReclamar)
        .eq("empresa_id", params.empresaId);
    }

    auditLogService
      .logCustomEvent({
        entityType: "ordenes_servicio",
        entityId: nuevaOrden.id,
        action: "CREATE",
        severity: params.causa === "ERROR_INSTALACION" ? "WARNING" : "INFO",
        summary: `Orden de Garantía #${1000 + Number(nuevaOrden.folio || 0)} (${params.causa}) ligada a OS #${params.ordenOrigenFolio ? 1000 + params.ordenOrigenFolio : params.ordenOrigenId.slice(0, 6)}`,
        motivo: params.motivo.trim(),
      })
      .catch(() => {});

    return {
      success: true,
      nuevaOrdenId: nuevaOrden.id,
      nuevaOrdenFolio: nuevaOrden.folio,
      error: null,
    };
  },

  async listarGarantiasRelacionadas(
    empresaId: string,
    ordenId: string
  ): Promise<{ hijas: GarantiaRelacionada[] }> {
    const supabase = createClient();
    const { data } = await supabase
      .from("ordenes_servicio")
      .select(
        "id, folio, estado, causa_garantia, notas_garantia, fecha_ingreso, descuento_comision_garantia_mxn"
      )
      .eq("empresa_id", empresaId)
      .eq("orden_origen_id", ordenId)
      .order("fecha_ingreso", { ascending: false });

    return { hijas: (data || []) as GarantiaRelacionada[] };
  },

  async listarMaquilasOrden(
    empresaId: string,
    ordenServicioId: string
  ): Promise<{ data: OrdenMaquila[]; error: string | null }> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("ordenes_maquila_externa")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("orden_servicio_id", ordenServicioId)
      .order("created_at", { ascending: false });

    if (error) return { data: [], error: error.message };
    return { data: data || [], error: null };
  },

  async crearMaquila(params: {
    empresaId: string;
    sucursalId?: string | null;
    ordenServicioId: string;
    tallerExternoNombre: string;
    piezaDescripcion: string;
    trabajoSolicitado: string;
    costoMaquila: number;
    precioCliente: number;
    fechaPromesa?: string | null;
    notas?: string | null;
    usuarioId?: string | null;
  }): Promise<{ data: OrdenMaquila | null; error: string | null }> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("ordenes_maquila_externa")
      .insert({
        empresa_id: params.empresaId,
        sucursal_id: params.sucursalId || null,
        orden_servicio_id: params.ordenServicioId,
        taller_externo_nombre: params.tallerExternoNombre.trim(),
        pieza_descripcion: params.piezaDescripcion.trim(),
        trabajo_solicitado: params.trabajoSolicitado.trim(),
        estatus: "ENVIADO",
        costo_maquila: Math.max(0, Number(params.costoMaquila) || 0),
        precio_cliente: Math.max(0, Number(params.precioCliente) || 0),
        fecha_promesa: params.fechaPromesa || null,
        notas: params.notas?.trim() || null,
        created_by: params.usuarioId || null,
      })
      .select()
      .single();

    if (error) return { data: null, error: error.message };
    return { data, error: null };
  },

  async actualizarEstatusMaquila(
    empresaId: string,
    maquilaId: string,
    estatus: MaquilaEstatus
  ): Promise<{ success: boolean; error: string | null }> {
    const supabase = createClient();
    const { error } = await supabase
      .from("ordenes_maquila_externa")
      .update({
        estatus,
        fecha_recepcion: estatus === "RECIBIDO" ? new Date().toISOString() : undefined,
        updated_at: new Date().toISOString(),
      })
      .eq("id", maquilaId)
      .eq("empresa_id", empresaId);

    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  },

  async cargarMaquilaAOrden(params: {
    empresaId: string;
    maquila: OrdenMaquila;
  }): Promise<{ success: boolean; error: string | null }> {
    if (params.maquila.cargado_a_orden) {
      return { success: false, error: "Esta maquila ya fue cargada a la cotización de la orden." };
    }
    const supabase = createClient();

    // Claim atómico contra doble clic / concurrencia
    const { data: claimed, error: claimErr } = await supabase
      .from("ordenes_maquila_externa")
      .update({ cargado_a_orden: true, updated_at: new Date().toISOString() })
      .eq("id", params.maquila.id)
      .eq("empresa_id", params.empresaId)
      .eq("cargado_a_orden", false)
      .select("id")
      .maybeSingle();

    if (claimErr) return { success: false, error: claimErr.message };
    if (!claimed) {
      return { success: false, error: "Esta maquila ya fue cargada previamente a la orden." };
    }

    const { error: refErr } = await supabase.from("orden_servicio_refacciones").insert({
      empresa_id: params.empresaId,
      orden_servicio_id: params.maquila.orden_servicio_id,
      nombre: `Maquila: ${params.maquila.pieza_descripcion} (${params.maquila.trabajo_solicitado})`,
      proveedor: params.maquila.taller_externo_nombre,
      cantidad: 1,
      costo_unitario: Number(params.maquila.costo_maquila || 0),
      precio_unitario: Number(params.maquila.precio_cliente || 0),
      subtotal: Number(params.maquila.precio_cliente || 0),
      estatus_aprobacion: "Aprobado",
      paquete_operacion: "Maquila Externa",
    });

    if (refErr) {
      // Revertir claim si falló el insert
      await supabase
        .from("ordenes_maquila_externa")
        .update({ cargado_a_orden: false, updated_at: new Date().toISOString() })
        .eq("id", params.maquila.id)
        .eq("empresa_id", params.empresaId);
      return { success: false, error: refErr.message };
    }

    return { success: true, error: null };
  },
};
