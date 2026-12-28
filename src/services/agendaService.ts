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
    endIso: string,
    sucursalId?: string | null
  ): Promise<{ data: CitaConRelaciones[]; error: string | null }> {
    const supabase = createClient();
    let query = supabase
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
      .lte("fecha_cita", endIso);

    if (sucursalId) {
      query = query.or(`sucursal_id.eq.${sucursalId},sucursal_id.is.null`);
    }

    const { data, error } = await query.order("fecha_cita", { ascending: true });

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
  ): Promise<{ error: string | null }> {
    const supabase = createClient();
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("citas")
      .update({ recordatorio_24h_enviado_at: nowIso })
      .eq("id", citaId)
      .eq("empresa_id", empresaId);

    if (error) return { error: error.message };

    // Sincronizar con recordatorios_log (3B.6) para evitar doble envío desde /mensajes
    await supabase
      .from("recordatorios_log")
      .update({ estatus: "ENVIADO", enviado_at: nowIso })
      .eq("empresa_id", empresaId)
      .eq("cita_id", citaId)
      .eq("estatus", "PENDIENTE");

    return { error: null };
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
    const estNorm = String(params.cita.estado || "").trim().toLowerCase();
    if (estNorm === "cancelada" || estNorm === "no asistió" || estNorm === "no asistio" || estNorm === "check-in") {
      return {
        success: false,
        error: `No se puede hacer Check-in de una cita en estado "${params.cita.estado}".`,
      };
    }
    if (!params.cita.vehiculo_id) {
      return {
        success: false,
        error: "Asigna un vehículo a esta cita antes de hacer Check-in al Tablero.",
      };
    }

    const supabase = createClient();

    // Claim atómico para evitar órdenes duplicadas por doble clic o concurrencia
    const { data: claimed, error: claimErr } = await supabase
      .from("citas")
      .update({ estado: "Check-in" })
      .eq("id", params.cita.id)
      .eq("empresa_id", params.empresaId)
      .is("orden_servicio_id", null)
      .neq("estado", "Check-in")
      .select("id")
      .maybeSingle();

    if (claimErr) {
      return { success: false, error: claimErr.message };
    }
    if (!claimed) {
      return {
        success: false,
        error: "Esta cita ya fue procesada por otro usuario. Actualiza la agenda.",
      };
    }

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
      // Rollback del claim si falló la creación de la orden
      await supabase
        .from("citas")
        .update({ estado: params.cita.estado })
        .eq("id", params.cita.id)
        .eq("empresa_id", params.empresaId);
      return {
        success: false,
        error: ordErr?.message || "No se pudo crear la orden en el tablero.",
      };
    }

    // Vincular orden_servicio_id inmediatamente
    const { error: linkErr } = await supabase
      .from("citas")
      .update({
        estado: "Check-in",
        orden_servicio_id: newOrder.id,
      })
      .eq("id", params.cita.id)
      .eq("empresa_id", params.empresaId);

    if (linkErr) {
      return {
        success: false,
        error: `Orden #${1000 + Number(newOrder.folio || 0)} creada, pero falló vincularla a la cita: ${linkErr.message}`,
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
