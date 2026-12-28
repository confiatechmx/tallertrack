import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import { auditLogService } from "@/services/auditLogService";
import { prorateKitItemPrices } from "@/lib/insumosKitsEngine";

export type InventarioInsumo = Database["public"]["Tables"]["inventario_insumos"]["Row"];
export type InventarioInsumoInsert = Database["public"]["Tables"]["inventario_insumos"]["Insert"];
export type ValeAlmacenInsumo = Database["public"]["Tables"]["vales_almacen_insumos"]["Row"];
export type KitServicio = Database["public"]["Tables"]["kits_servicio"]["Row"];
export type KitServicioItem = Database["public"]["Tables"]["kit_servicio_items"]["Row"];

export interface KitConItems extends KitServicio {
  kit_servicio_items: KitServicioItem[];
}

export const InsumosKitsService = {
  async listarInsumos(empresaId: string): Promise<{ data: InventarioInsumo[]; error: string | null }> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("inventario_insumos")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("activo", true)
      .order("categoria", { ascending: true })
      .order("nombre", { ascending: true });

    if (error) return { data: [], error: error.message };
    return { data: data || [], error: null };
  },

  async guardarInsumo(
    payload: InventarioInsumoInsert & { id?: string }
  ): Promise<{ data: InventarioInsumo | null; error: string | null }> {
    const supabase = createClient();
    if (payload.id) {
      const { id, ...rest } = payload;
      const { data, error } = await supabase
        .from("inventario_insumos")
        .update({ ...rest, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("empresa_id", payload.empresa_id)
        .select()
        .single();
      if (error) return { data: null, error: error.message };
      return { data, error: null };
    }

    const { data, error } = await supabase
      .from("inventario_insumos")
      .insert(payload)
      .select()
      .single();
    if (error) return { data: null, error: error.message };
    return { data, error: null };
  },

  async reabastecerInsumo(
    _empresaId: string,
    insumoId: string,
    cantidadSumar: number,
    _stockActual?: number
  ): Promise<{ nuevoStock: number | null; error: string | null }> {
    if (cantidadSumar <= 0) return { nuevoStock: null, error: "Cantidad debe ser mayor a 0." };
    const supabase = createClient();
    const { data, error } = await supabase.rpc("fn_reabastecer_insumo", {
      p_insumo_id: insumoId,
      p_cantidad: cantidadSumar,
    });
    if (error) return { nuevoStock: null, error: error.message };
    const res = data as { success?: boolean; nuevo_stock?: number; message?: string } | null;
    if (!res?.success) {
      return { nuevoStock: null, error: res?.message || "No se pudo reabastecer el insumo." };
    }
    return { nuevoStock: Number(res.nuevo_stock ?? 0), error: null };
  },

  async despacharValeConPin(params: {
    insumoId: string;
    cantidad: number;
    ordenServicioId?: string | null;
    mecanicoId?: string | null;
    pinVerificado: boolean;
    notas?: string | null;
    agregarAOrden?: boolean;
  }): Promise<{
    success: boolean;
    nuevoStock?: number;
    valeId?: string;
    error: string | null;
  }> {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("fn_despachar_vale_insumo", {
      p_insumo_id: params.insumoId,
      p_cantidad: params.cantidad,
      p_orden_servicio_id: params.ordenServicioId || undefined,
      p_mecanico_id: params.mecanicoId || undefined,
      p_pin_verificado: params.pinVerificado,
      p_notas: params.notas || undefined,
      p_agregar_a_orden: Boolean(params.agregarAOrden),
    });

    if (error) {
      return { success: false, error: error.message };
    }

    const parsed = (data || {}) as { vale_id?: string; nuevo_stock?: number };
    auditLogService
      .logCustomEvent({
        entityType: "inventario_insumos",
        entityId: params.insumoId,
        action: "UPDATE",
        severity: "INFO",
        summary: `Vale almacén (${params.pinVerificado ? "PIN verificado" : "sin PIN"}): -${params.cantidad} unidades`,
      })
      .catch(() => {});

    return {
      success: true,
      valeId: parsed.vale_id,
      nuevoStock: parsed.nuevo_stock,
      error: null,
    };
  },

  async listarValesRecientes(empresaId: string, limit = 25): Promise<ValeAlmacenInsumo[]> {
    const supabase = createClient();
    const { data } = await supabase
      .from("vales_almacen_insumos")
      .select("*")
      .eq("empresa_id", empresaId)
      .order("created_at", { ascending: false })
      .limit(limit);
    return data || [];
  },

  async listarKits(empresaId: string): Promise<{ data: KitConItems[]; error: string | null }> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("kits_servicio")
      .select("*, kit_servicio_items(*)")
      .eq("empresa_id", empresaId)
      .eq("activo", true)
      .order("nombre", { ascending: true });

    if (error) return { data: [], error: error.message };
    return { data: (data as unknown as KitConItems[]) || [], error: null };
  },

  async crearKit(params: {
    empresaId: string;
    nombre: string;
    descripcion?: string | null;
    categoria: string;
    tiempoEstimadoHoras: number;
    precioPaqueteSugerido?: number | null;
    items: Array<{
      tipo: "SERVICIO" | "INSUMO" | "REFACCION_LIBRE";
      servicio_id?: string | null;
      insumo_id?: string | null;
      descripcion: string;
      cantidad: number;
      precio_unitario: number;
      costo_unitario: number;
    }>;
  }): Promise<{ kit: KitServicio | null; error: string | null }> {
    const supabase = createClient();
    const { data: kit, error: kitErr } = await supabase
      .from("kits_servicio")
      .insert({
        empresa_id: params.empresaId,
        nombre: params.nombre.trim(),
        descripcion: params.descripcion?.trim() || null,
        categoria: params.categoria || "Mantenimiento",
        tiempo_estimado_horas: Math.max(0.25, Number(params.tiempoEstimadoHoras) || 1),
        precio_paquete_sugerido:
          params.precioPaqueteSugerido && params.precioPaqueteSugerido > 0
            ? params.precioPaqueteSugerido
            : null,
      })
      .select()
      .single();

    if (kitErr || !kit) {
      return { kit: null, error: kitErr?.message || "No se pudo crear el kit." };
    }

    if (params.items.length > 0) {
      const itemsPayload = params.items.map((it, idx) => ({
        empresa_id: params.empresaId,
        kit_id: kit.id,
        tipo: it.tipo,
        servicio_id: it.servicio_id || null,
        insumo_id: it.insumo_id || null,
        descripcion: it.descripcion.trim(),
        cantidad: Math.max(0.01, Number(it.cantidad) || 1),
        precio_unitario: Math.max(0, Number(it.precio_unitario) || 0),
        costo_unitario: Math.max(0, Number(it.costo_unitario) || 0),
        orden: idx,
      }));
      const { error: itemsErr } = await supabase
        .from("kit_servicio_items")
        .insert(itemsPayload);
      if (itemsErr) {
        return { kit, error: itemsErr.message };
      }
    }

    return { kit, error: null };
  },

  async eliminarKit(empresaId: string, kitId: string): Promise<{ success: boolean; error: string | null }> {
    const supabase = createClient();
    const { error } = await supabase
      .from("kits_servicio")
      .update({ activo: false, updated_at: new Date().toISOString() })
      .eq("id", kitId)
      .eq("empresa_id", empresaId);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  },

  /**
   * Aplica un Kit de Servicio (Canned Job) en 1 clic a una orden:
   * inserta servicios en `orden_servicio_servicios`, insumos/refacciones en `orden_servicio_refacciones`
   * (descontando stock fraccionable si está ligado a `inventario_insumos` y hay existencia),
   * agrupados bajo `paquete_operacion = kit.nombre`.
   */
  async aplicarKitAOrden(params: {
    empresaId: string;
    ordenId: string;
    kit: KitConItems;
  }): Promise<{
    success: boolean;
    itemsAdded: number;
    stockWarnings: string[];
    error: string | null;
  }> {
    const supabase = createClient();
    const rawItems = params.kit.kit_servicio_items || [];
    if (rawItems.length === 0) {
      return {
        success: false,
        itemsAdded: 0,
        stockWarnings: [],
        error: "Este kit no tiene partidas configuradas.",
      };
    }

    const proratedItems = prorateKitItemPrices(
      rawItems,
      params.kit.precio_paquete_sugerido
    );

    let itemsAdded = 0;
    const stockWarnings: string[] = [];

    for (const item of proratedItems) {
      const qty = Math.max(0.01, Number(item.cantidad) || 1);
      const unitPrice = item.precio_unitario_final;
      const unitCost = Math.max(0, Number(item.costo_unitario) || 0);
      const subtotal = item.subtotal_final;

      if (item.tipo === "SERVICIO") {
        const { error } = await supabase.from("orden_servicio_servicios").insert({
          empresa_id: params.empresaId,
          orden_servicio_id: params.ordenId,
          servicio_id: item.servicio_id || null,
          concepto_personalizado: item.descripcion,
          cantidad: Math.max(1, Math.round(qty)),
          precio_cobrado: unitPrice,
          estatus_aprobacion: "Aprobado",
          paquete_operacion: params.kit.nombre,
        });
        if (error) return { success: false, itemsAdded, stockWarnings, error: error.message };
        itemsAdded++;
      } else {
        let dispatchedViaRpc = false;
        if (item.tipo === "INSUMO" && item.insumo_id) {
          const valeRes = await this.despacharValeConPin({
            insumoId: item.insumo_id,
            cantidad: qty,
            ordenServicioId: params.ordenId,
            pinVerificado: false,
            notas: `Kit: ${params.kit.nombre}`,
            agregarAOrden: false,
          });
          dispatchedViaRpc = valeRes.success;
          if (!valeRes.success) {
            stockWarnings.push(`${item.descripcion}: ${valeRes.error || "stock insuficiente en almacén"}`);
          }
        }

        const { error } = await supabase.from("orden_servicio_refacciones").insert({
          empresa_id: params.empresaId,
          orden_servicio_id: params.ordenId,
          nombre: item.descripcion,
          proveedor: dispatchedViaRpc ? "Almacén Interno" : "Kit de Servicio",
          cantidad: qty,
          costo_unitario: unitCost,
          precio_unitario: unitPrice,
          subtotal,
          estatus_aprobacion: "Aprobado",
          paquete_operacion: params.kit.nombre,
        });
        if (error) return { success: false, itemsAdded, stockWarnings, error: error.message };
        itemsAdded++;
      }
    }

    return { success: true, itemsAdded, stockWarnings, error: null };
  },
};
