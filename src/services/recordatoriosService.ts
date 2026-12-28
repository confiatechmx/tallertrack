import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import {
  DEFAULT_REMINDER_RULES,
  type ReglaRecordatorioConfig,
} from "@/lib/recordatoriosEngine";

export type RecordatorioReglaRow =
  Database["public"]["Tables"]["recordatorios_reglas"]["Row"];

export type RecordatorioLogRow =
  Database["public"]["Tables"]["recordatorios_log"]["Row"] & {
    cliente?: { nombre: string; telefono: string | null } | null;
    vehiculo?: {
      marca: string;
      modelo: string;
      anio: number | null;
      placas: string | null;
    } | null;
  };

export const recordatoriosService = {
  async getOrSeedReglas(
    empresaId: string,
    canWriteSeed: boolean
  ): Promise<RecordatorioReglaRow[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("recordatorios_reglas")
      .select("*")
      .eq("empresa_id", empresaId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    if (data && data.length > 0) return data;

    if (!canWriteSeed) {
      // Devolver defaults virtuales para lectura si un no-admin abre por primera vez
      return DEFAULT_REMINDER_RULES.map((r, idx) => ({
        id: `default-${idx}`,
        empresa_id: empresaId,
        codigo: r.codigo,
        nombre: r.nombre,
        tipo: r.tipo,
        dias_intervalo: r.dias_intervalo,
        km_intervalo: r.km_intervalo,
        palabras_clave: r.palabras_clave,
        plantilla_mensaje: r.plantilla_mensaje,
        waba_template_name: r.waba_template_name,
        waba_template_lang: r.waba_template_lang,
        activa: r.activa,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }));
    }

    const inserts: Database["public"]["Tables"]["recordatorios_reglas"]["Insert"][] =
      DEFAULT_REMINDER_RULES.map((r) => ({
        empresa_id: empresaId,
        codigo: r.codigo,
        nombre: r.nombre,
        tipo: r.tipo,
        dias_intervalo: r.dias_intervalo,
        km_intervalo: r.km_intervalo,
        palabras_clave: r.palabras_clave,
        plantilla_mensaje: r.plantilla_mensaje,
        waba_template_name: r.waba_template_name,
        waba_template_lang: r.waba_template_lang,
        activa: r.activa,
      }));

    const { data: seeded, error: seedErr } = await supabase
      .from("recordatorios_reglas")
      .upsert(inserts, { onConflict: "empresa_id,codigo" })
      .select("*");

    if (seedErr) throw seedErr;
    return seeded || [];
  },

  async updateRegla(
    empresaId: string,
    reglaId: string,
    patch: Partial<
      Pick<
        ReglaRecordatorioConfig,
        | "activa"
        | "dias_intervalo"
        | "km_intervalo"
        | "plantilla_mensaje"
        | "waba_template_name"
        | "waba_template_lang"
      >
    >
  ): Promise<RecordatorioReglaRow> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("recordatorios_reglas")
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reglaId)
      .eq("empresa_id", empresaId)
      .select("*")
      .single();

    if (error) throw error;
    return data;
  },

  async listLogs(
    empresaId: string,
    estatusFilter?: "TODOS" | "PENDIENTE" | "ENVIADO" | "FALLIDO" | "DESCARTADO"
  ): Promise<RecordatorioLogRow[]> {
    const supabase = createClient();
    let query = supabase
      .from("recordatorios_log")
      .select(
        `*,
         cliente:clientes(nombre, telefono),
         vehiculo:vehiculos(marca, modelo, anio, placas)`
      )
      .eq("empresa_id", empresaId)
      .order("created_at", { ascending: false })
      .limit(150);

    if (estatusFilter && estatusFilter !== "TODOS") {
      query = query.eq("estatus", estatusFilter);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as unknown as RecordatorioLogRow[];
  },

  async markLogStatus(
    empresaId: string,
    logId: string,
    estatus: "ENVIADO" | "DESCARTADO" | "FALLIDO",
    extra?: {
      externalMessageId?: string | null;
      errorDetalle?: string | null;
      citaId?: string | null;
    }
  ): Promise<void> {
    const supabase = createClient();
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("recordatorios_log")
      .update({
        estatus,
        external_message_id: extra?.externalMessageId ?? null,
        error_detalle: extra?.errorDetalle ?? null,
        enviado_at: estatus === "ENVIADO" ? nowIso : null,
      })
      .eq("id", logId)
      .eq("empresa_id", empresaId);

    if (error) throw error;

    if (estatus === "ENVIADO" && extra?.citaId) {
      await supabase
        .from("citas")
        .update({ recordatorio_24h_enviado_at: nowIso })
        .eq("id", extra.citaId)
        .eq("empresa_id", empresaId);
    }
  },
};
