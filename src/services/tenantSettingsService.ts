import { createClient } from "@/lib/supabase/client";

export type BusinessProfile = "llantera_servicio_rapido" | "mecanica_general" | "hibrido";
export type CajaMode = "SIMPLE" | "DUAL";
export type PrintFormatSetting = "LETTER" | "THERMAL_80MM" | "THERMAL_58MM";

export interface TenantSettings {
  empresa_id: string;
  business_profile: BusinessProfile;
  caja_mode: CajaMode;
  print_format: PrintFormatSetting;
  portal_dvi_enabled: boolean;
  firmas_recibo_enabled: boolean;
  mostrar_diferidos_en_nota: boolean;
  tolerancia_arqueo_mxn: number;
  profeco_rpca_numero: string | null;
  profeco_garantia_dias: number;
  profeco_garantia_km: number;
  recibo_pie_pagina: string | null;
  whatsapp_plantilla_cotizacion: string | null;
  whatsapp_plantilla_orden_lista: string | null;
  onboarding_completado: boolean;
  shop_supplies_enabled: boolean;
  shop_supplies_pct: number;
  shop_supplies_max_mxn: number;
  shop_supplies_label: string;
  updated_at?: string;
}

export const DEFAULT_TENANT_SETTINGS: Omit<TenantSettings, "empresa_id"> = {
  business_profile: "llantera_servicio_rapido",
  caja_mode: "SIMPLE",
  print_format: "THERMAL_80MM",
  portal_dvi_enabled: false,
  firmas_recibo_enabled: false,
  mostrar_diferidos_en_nota: false,
  tolerancia_arqueo_mxn: 50,
  profeco_rpca_numero: null,
  profeco_garantia_dias: 60,
  profeco_garantia_km: 3000,
  recibo_pie_pagina: null,
  whatsapp_plantilla_cotizacion: null,
  whatsapp_plantilla_orden_lista: null,
  onboarding_completado: false,
  shop_supplies_enabled: false,
  shop_supplies_pct: 5,
  shop_supplies_max_mxn: 250,
  shop_supplies_label: "Insumos de taller (Shop Supplies)",
};

export const BUSINESS_PROFILE_META: Record<
  BusinessProfile,
  { label: string; description: string; defaultEstaciones: string[] }
> = {
  llantera_servicio_rapido: {
    label: "Centro Llantero y Servicio Rápido",
    description: "Optimizado para venta y montaje de llantas, alineación, balanceo, frenos y mostrador ágil.",
    defaultEstaciones: ["Bahía Llantas 1", "Bahía Llantas 2", "Alineación y Balanceo", "Servicio Rápido"],
  },
  mecanica_general: {
    label: "Taller Mecánico General",
    description: "Enfocado en diagnósticos, reparaciones mayores, refacciones y seguimiento de bahías.",
    defaultEstaciones: ["Rampa 1", "Rampa 2", "Diagnóstico", "Patio de Espera"],
  },
  hibrido: {
    label: "Centro Automotriz Integral (Híbrido)",
    description: "Combina operación de llantera con mecánica general, frenos, suspensión y mantenimiento preventivo.",
    defaultEstaciones: ["Bahía Llantas", "Alineación", "Rampa Mecánica 1", "Rampa Mecánica 2"],
  },
};

export const tenantSettingsService = {
  async getSettings(empresaId: string): Promise<TenantSettings> {
    if (!empresaId) {
      return { empresa_id: "", ...DEFAULT_TENANT_SETTINGS };
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from("tenant_settings")
      .select("*")
      .eq("empresa_id", empresaId)
      .maybeSingle();

    if (error || !data) {
      return { empresa_id: empresaId, ...DEFAULT_TENANT_SETTINGS };
    }

    const row = data as Record<string, unknown>;
    return {
      empresa_id: String(row.empresa_id || empresaId),
      business_profile: (row.business_profile as BusinessProfile) || DEFAULT_TENANT_SETTINGS.business_profile,
      caja_mode: (row.caja_mode as CajaMode) || DEFAULT_TENANT_SETTINGS.caja_mode,
      print_format: (row.print_format as PrintFormatSetting) || DEFAULT_TENANT_SETTINGS.print_format,
      portal_dvi_enabled: Boolean(row.portal_dvi_enabled),
      firmas_recibo_enabled: Boolean(row.firmas_recibo_enabled),
      mostrar_diferidos_en_nota: Boolean(row.mostrar_diferidos_en_nota),
      tolerancia_arqueo_mxn: Number(row.tolerancia_arqueo_mxn ?? DEFAULT_TENANT_SETTINGS.tolerancia_arqueo_mxn),
      profeco_rpca_numero: (row.profeco_rpca_numero as string) || null,
      profeco_garantia_dias: Number(row.profeco_garantia_dias ?? DEFAULT_TENANT_SETTINGS.profeco_garantia_dias),
      profeco_garantia_km: Number(row.profeco_garantia_km ?? DEFAULT_TENANT_SETTINGS.profeco_garantia_km),
      recibo_pie_pagina: (row.recibo_pie_pagina as string) || null,
      whatsapp_plantilla_cotizacion: (row.whatsapp_plantilla_cotizacion as string) || null,
      whatsapp_plantilla_orden_lista: (row.whatsapp_plantilla_orden_lista as string) || null,
      onboarding_completado: Boolean(row.onboarding_completado),
      shop_supplies_enabled: Boolean(row.shop_supplies_enabled),
      shop_supplies_pct: Number(row.shop_supplies_pct ?? DEFAULT_TENANT_SETTINGS.shop_supplies_pct),
      shop_supplies_max_mxn: Number(row.shop_supplies_max_mxn ?? DEFAULT_TENANT_SETTINGS.shop_supplies_max_mxn),
      shop_supplies_label: (row.shop_supplies_label as string) || DEFAULT_TENANT_SETTINGS.shop_supplies_label,
      updated_at: row.updated_at as string | undefined,
    };
  },

  async saveSettings(
    empresaId: string,
    updates: Partial<Omit<TenantSettings, "empresa_id" | "updated_at">>
  ): Promise<{ success: boolean; error?: string }> {
    if (!empresaId) {
      return { success: false, error: "empresaId requerido" };
    }

    const supabase = createClient();
    const { error } = await supabase
      .from("tenant_settings")
      .upsert(
        {
          empresa_id: empresaId,
          ...updates,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "empresa_id" }
      );

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  },
};
