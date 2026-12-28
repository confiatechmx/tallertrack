import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import { InsumosKitsService, type KitConItems } from "@/services/insumosKitsService";
import { auditLogService } from "@/services/auditLogService";

export type CitaRow = Database["public"]["Tables"]["citas"]["Row"];

export interface CitaConRelaciones extends CitaRow {
  cliente?: { id: string; nombre: string; telefono: string | null } | null;
  vehiculo?: {
    id: string;
    marca: string;
    modelo: string;
    placas: string | null;
    anio: number | null;
    kilometraje_actual: number;
  } | null;
  mecanico?: { id: string; nombre: string } | null;
  kit?: { id: string; nombre: string } | null;
}

export const AgendaService = {
  async listarCitasRango(
    empresaId: string,
    startIso: string,
    endIso: string
  ): Promise<{ data: CitaConRelaciones[]; error: string | null }> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("citas")
      .select(
        `*,
         cliente:clientes ( id, nombre, telefono ),
         vehiculo:vehiculos ( id, marca, modelo, placas, anio, kilometraje_actual ),
         mecanico:empleados ( id, nombre ),
         kit:kits_servicio ( id, nombre )`
      )
      .eq("empresa_id", empresaId)
      .gte("fecha_cita", startIso)
      .lte("fecha_cita", endIso)
      .order("fecha_cita", { ascending: true });

    if (error) return { data: [], error: error.message };
    return { data: (data as unknown as CitaConRelaciones[]) || [], error: null };
  },

  async crearCita(params: {
    empresaId: string;
    sucursalId?: string | null;
    clienteId: string;
    vehiculoId?: string | null;
    mecanicoId?: string | null;
    bahiaRampa?: string | null;
    fechaCitaIso: string;
    duracionMinutos: number;
    motivo: string;
    kitServicioId?: string | null;
    notas?: string | null;
  }): Promise<{ data: CitaRow | null; error: string | null }> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("citas")
      .insert({
        empresa_id: params.empresaId,
        sucursal_id: params.sucursalId || null,
        cliente_id: params.clienteId,
        vehiculo_id: params.vehiculoId || null,
        mecanico_id: params.mecanicoId || null,
        bahia_rampa: params.bahiaRampa || null,
        fecha_cita: params.fechaCitaIso,
        duracion_minutos: Math.min(480, Math.max(15, Number(params.duracionMinutos) || 60)),
        motivo: params.motivo.trim(),
        kit_servicio_id: params.kitServicioId || null,
        notas: params.notas?.trim() || null,
        estado: "Programada",
      })
      .select()
      .single();

    if (error) return { data: null, error: error.message };
    return { data, error: null };
  },

  async actualizarEstadoCita(
    empresaId: string,
    citaId: string,
    estado: string
  ): Promise<{ success: boolean; error: string | null }> {
    const supabase = createClient();
    const { error } = await supabase
      .from("citas")
      .update({ estado })
      .eq("id", citaId)
      .eq("empresa_id", empresaId);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  },

  async marcarRecordatorioEnviado(
    empresaId: string,
    citaId: string
  ): Promise<void> {
    const supabase = createClient();
    await supabase
      .from("citas")
      .update({ recordatorio_24h_enviado_at: new Date().toISOString() })
      .eq("id", citaId)
      .eq("empresa_id", empresaId);
  },

  /**
   * Check-in en 1 clic: convierte una Cita programada en una Orden de Servicio activa
   * en el Tablero Kanban (con bahía, mecánico y Kit de Servicio pre-cargado si aplica).
   */
  async checkInCitaAOrden(params: {
    empresaId: string;
    sucursalId?: string | null;
    cita: CitaConRelaciones;
    kitCompleto?: KitConItems | null;
  }): Promise<{
    success: boolean;
    ordenId?: string;
    ordenFolio?: number;
    error: string | null;
  }> {
    if (params.cita.orden_servicio_id) {
      return { success: false, error: "Esta cita ya tiene una orden de servicio creada." };
    }
    if (!params.cita.vehiculo_id) {
      return {
        success: false,
        error: "Asigna un vehículo a esta cita antes de hacer Check-in al Tablero.",
      };
    }

    const supabase = createClient();
    const { data: newOrder, error: ordErr } = await supabase
      .from("ordenes_servicio")
      .insert({
        empresa_id: params.empresaId,
        sucursal_id: params.sucursalId || params.cita.sucursal_id || null,
        cliente_id: params.cita.cliente_id,
        vehiculo_id: params.cita.vehiculo_id,
        mecanico_id: params.cita.mecanico_id || null,
        bahia_rampa: params.cita.bahia_rampa || null,
        kilometraje_ingreso: Number(params.cita.vehiculo?.kilometraje_actual || 0),
        nivel_gasolina: "No Aplica",
        estado: "Citas del Día",
        estatus_pago: "Pendiente",
        problema_reportado: params.cita.motivo,
        notas_recepcion: params.cita.notas || null,
      })
      .select("id, folio")
      .single();

    if (ordErr || !newOrder) {
      return {
        success: false,
        error: ordErr?.message || "No se pudo crear la orden en el tablero.",
      };
    }

    // Si la cita traía un Kit de Servicio, aplicarlo automáticamente en 1 clic
    if (params.kitCompleto) {
      await InsumosKitsService.aplicarKitAOrden({
        empresaId: params.empresaId,
        ordenId: newOrder.id,
        kit: params.kitCompleto,
      });
    }

    await supabase
      .from("citas")
      .update({
        estado: "Check-in",
        orden_servicio_id: newOrder.id,
      })
      .eq("id", params.cita.id)
      .eq("empresa_id", params.empresaId);

    auditLogService
      .logCustomEvent({
        entityType: "citas",
        entityId: params.cita.id,
        action: "UPDATE",
        severity: "INFO",
        summary: `Check-in de cita → Orden #${1000 + Number(newOrder.folio || 0)} (${params.cita.bahia_rampa || "Sin bahía"})`,
      })
      .catch(() => {});

    return {
      success: true,
      ordenId: newOrder.id,
      ordenFolio: newOrder.folio,
      error: null,
    };
  },
};
