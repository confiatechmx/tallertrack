import { supabase } from "@/lib/supabase";
import { Database } from "@/types/database.types";

export type TenantPlazoGarantia = Database["public"]["Tables"]["tenant_plazos_garantia"]["Row"];
export type TenantPlazoGarantiaInsert = Database["public"]["Tables"]["tenant_plazos_garantia"]["Insert"];
export type TenantPlazoGarantiaUpdate = Database["public"]["Tables"]["tenant_plazos_garantia"]["Update"];

export const DEFAULT_GARANTIA_PLAZOS: string[] = [
  "30 días",
  "60 días",
  "90 días (3 meses)",
  "6 meses",
  "1 año",
  "2 años",
  "5 años",
];

export const TenantGarantiasService = {
  /**
   * Obtiene los plazos de garantía activos de la empresa ordenados.
   */
  async obtenerPlazos(
    empresaId?: string
  ): Promise<{ data: TenantPlazoGarantia[]; error: string | null }> {
    try {
      let query = supabase
        .from("tenant_plazos_garantia")
        .select("*")
        .eq("activo", true);

      if (empresaId) {
        query = query.eq("empresa_id", empresaId);
      }

      const { data, error } = await query.order("orden", { ascending: true });
      if (error) throw error;

      return { data: (data as TenantPlazoGarantia[]) || [], error: null };
    } catch (err: any) {
      console.error("Error al obtener plazos de garantía:", err);
      return { data: [], error: err.message || "Error al consultar plazos de garantía" };
    }
  },

  /**
   * Obtiene todos los plazos (activos e inactivos) para configuración.
   */
  async obtenerTodosLosPlazos(
    empresaId: string
  ): Promise<{ data: TenantPlazoGarantia[]; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("tenant_plazos_garantia")
        .select("*")
        .eq("empresa_id", empresaId)
        .order("orden", { ascending: true });

      if (error) throw error;
      return { data: (data as TenantPlazoGarantia[]) || [], error: null };
    } catch (err: any) {
      console.error("Error al obtener catálogo de garantías:", err);
      return { data: [], error: err.message || "Error al consultar catálogo de garantías" };
    }
  },

  async crearPlazo(
    plazo: TenantPlazoGarantiaInsert
  ): Promise<{ data: TenantPlazoGarantia | null; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("tenant_plazos_garantia")
        .insert(plazo)
        .select()
        .single();

      if (error) throw error;
      return { data: data as TenantPlazoGarantia, error: null };
    } catch (err: any) {
      console.error("Error al crear plazo de garantía:", err);
      return { data: null, error: err.message || "Error al crear plazo de garantía" };
    }
  },

  async actualizarPlazo(
    id: string,
    updates: TenantPlazoGarantiaUpdate
  ): Promise<{ data: TenantPlazoGarantia | null; error: string | null }> {
    try {
      const { data, error } = await supabase
        .from("tenant_plazos_garantia")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return { data: data as TenantPlazoGarantia, error: null };
    } catch (err: any) {
      console.error("Error al actualizar plazo de garantía:", err);
      return { data: null, error: err.message || "Error al actualizar plazo de garantía" };
    }
  },

  async eliminarPlazo(id: string): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase
        .from("tenant_plazos_garantia")
        .delete()
        .eq("id", id);

      if (error) throw error;
      return { error: null };
    } catch (err: any) {
      console.error("Error al eliminar plazo de garantía:", err);
      return { error: err.message || "Error al eliminar plazo de garantía" };
    }
  },
};
