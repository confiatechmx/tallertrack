"use client";

import React, { useEffect, useState } from "react";
import { Sliders, ShieldCheck, Printer, MessageSquare, Save, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  tenantSettingsService,
  BUSINESS_PROFILE_META,
  DEFAULT_TENANT_SETTINGS,
  type BusinessProfile,
  type CajaMode,
  type PrintFormatSetting,
} from "@/services/tenantSettingsService";

interface TenantAutogestionConfigProps {
  empresaId: string;
}

export function TenantAutogestionConfig({ empresaId }: TenantAutogestionConfigProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...DEFAULT_TENANT_SETTINGS });

  useEffect(() => {
    let active = true;
    if (!empresaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    tenantSettingsService
      .getSettings(empresaId)
      .then((s) => {
        if (!active) return;
        setForm({
          business_profile: s.business_profile,
          caja_mode: s.caja_mode,
          print_format: s.print_format,
          portal_dvi_enabled: s.portal_dvi_enabled,
          firmas_recibo_enabled: s.firmas_recibo_enabled,
          mostrar_diferidos_en_nota: s.mostrar_diferidos_en_nota,
          tolerancia_arqueo_mxn: s.tolerancia_arqueo_mxn,
          profeco_rpca_numero: s.profeco_rpca_numero,
          profeco_garantia_dias: s.profeco_garantia_dias,
          profeco_garantia_km: s.profeco_garantia_km,
          recibo_pie_pagina: s.recibo_pie_pagina,
          whatsapp_plantilla_cotizacion: s.whatsapp_plantilla_cotizacion,
          whatsapp_plantilla_orden_lista: s.whatsapp_plantilla_orden_lista,
          onboarding_completado: s.onboarding_completado,
          shop_supplies_enabled: s.shop_supplies_enabled,
          shop_supplies_pct: s.shop_supplies_pct,
          shop_supplies_max_mxn: s.shop_supplies_max_mxn,
          shop_supplies_label: s.shop_supplies_label,
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [empresaId]);

  const handleSave = async () => {
    if (!empresaId) {
      toast.error("No se encontró tu taller activo.");
      return;
    }
    setSaving(true);
    const res = await tenantSettingsService.saveSettings(empresaId, form);
    setSaving(false);
    if (res.success) {
      toast.success("Configuración personalizada guardada.");
    } else {
      toast.error(res.error || "Error al guardar configuración.");
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-[#1C3EFF]" />
        Cargando preferencias de tu taller...
      </div>
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-lg bg-[#1C3EFF]/10 text-[#1C3EFF] flex items-center justify-center shrink-0">
            <Sliders className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Perfil de Giro y Autogestión del Taller
            </h3>
            <p className="text-xs text-slate-500">
              Adapta el comportamiento de caja, recibos, garantías PROFECO y plantillas a la operación real de tu negocio.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1C3EFF] hover:bg-[#1632CC] disabled:opacity-60 text-white text-xs font-bold px-4 py-2.5 transition-colors cursor-pointer min-h-[40px]"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? "Guardando..." : "Guardar Perfil"}
        </button>
      </div>

      {/* 1. Perfil de Giro estilo Shopmonkey */}
      <div className="space-y-2.5">
        <label className="text-xs font-bold text-slate-800 block">
          1. Tipo de Taller (Perfil Operativo)
        </label>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(Object.keys(BUSINESS_PROFILE_META) as BusinessProfile[]).map((key) => {
            const meta = BUSINESS_PROFILE_META[key];
            const selected = form.business_profile === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, business_profile: key }))}
                className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                  selected
                    ? "border-[#1C3EFF] bg-[#1C3EFF]/5 ring-1 ring-[#1C3EFF]/30"
                    : "border-slate-200 hover:border-slate-300 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-bold text-slate-900">{meta.label}</span>
                  {selected && <CheckCircle2 className="h-4 w-4 text-[#1C3EFF] shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{meta.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Operación de Caja & Impresión */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1.5">
            Modo de Caja Mostrador
          </label>
          <select
            value={form.caja_mode}
            onChange={(e) => setForm((prev) => ({ ...prev, caja_mode: e.target.value as CajaMode }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-900 bg-white"
          >
            <option value="SIMPLE">Caja Simple (1 fondo operativo)</option>
            <option value="DUAL">Caja Dual (Fondo 1 Operativo + Fondo 2 Reserva)</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1.5">
            <Printer className="h-3.5 w-3.5 text-slate-400" />
            Formato de Recibo por Defecto
          </label>
          <select
            value={form.print_format}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, print_format: e.target.value as PrintFormatSetting }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-900 bg-white"
          >
            <option value="THERMAL_80MM">Ticket Térmico 80mm</option>
            <option value="THERMAL_58MM">Ticket Térmico 58mm</option>
            <option value="LETTER">Hoja Tamaño Carta</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1.5">
            Tolerancia de Arqueo Ciego (MXN)
          </label>
          <input
            type="number"
            min={0}
            step={10}
            value={form.tolerancia_arqueo_mxn}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                tolerancia_arqueo_mxn: Math.max(0, Number(e.target.value) || 0),
              }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-900 tabular-nums"
          />
        </div>
      </div>

      {/* 3. Toggles de Módulos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={form.portal_dvi_enabled}
            onChange={(e) => setForm((prev) => ({ ...prev, portal_dvi_enabled: e.target.checked }))}
            className="mt-0.5 h-4 w-4 accent-[#1C3EFF]"
          />
          <div>
            <span className="text-xs font-bold text-slate-900 block">
              Portal Público del Cliente y DVI (/orden/[id])
            </span>
            <span className="text-[11px] text-slate-500">
              Permite que el cliente vea fotos de ingreso y apruebe partidas desde su celular.
            </span>
          </div>
        </label>

        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={form.firmas_recibo_enabled}
            onChange={(e) => setForm((prev) => ({ ...prev, firmas_recibo_enabled: e.target.checked }))}
            className="mt-0.5 h-4 w-4 accent-[#1C3EFF]"
          />
          <div>
            <span className="text-xs font-bold text-slate-900 block">
              Bloque de Firma Física en Recibo Impreso
            </span>
            <span className="text-[11px] text-slate-500">
              Útil para flotillas corporativas o servicios a crédito con firma autógrafa.
            </span>
          </div>
        </label>

        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={form.mostrar_diferidos_en_nota}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, mostrar_diferidos_en_nota: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 accent-[#1C3EFF]"
          />
          <div>
            <span className="text-xs font-bold text-slate-900 block">
              Mostrar Trabajos Pospuestos (Diferidos) en Nota de Venta Impresa
            </span>
            <span className="text-[11px] text-slate-500">
              Por defecto solo aparecen en la Cotización y en el historial del vehículo. Actívalo si deseas imprimirlos también en la Nota de Venta como deslinde técnico.
            </span>
          </div>
        </label>
      </div>

      {/* 3B.1: Shop Supplies (Cargo configurable de insumos menores de taller) */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={form.shop_supplies_enabled}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, shop_supplies_enabled: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 accent-[#1C3EFF]"
          />
          <div>
            <span className="text-xs font-bold text-slate-900 block">
              Cargo de Insumos de Taller (Shop Supplies)
            </span>
            <span className="text-[11px] text-slate-600">
              Habilita un botón de 1 clic en cada orden para cobrar un % automático sobre mano de obra (trapos, limpiadores, tornillería menor, grasa) con tope máximo.
            </span>
          </div>
        </label>

        {form.shop_supplies_enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-1">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Porcentaje sobre Mano de Obra (%)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={form.shop_supplies_pct}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    shop_supplies_pct: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Tope Máximo por Orden (MXN)
              </label>
              <input
                type="number"
                min={0}
                step={10}
                value={form.shop_supplies_max_mxn}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    shop_supplies_max_mxn: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Concepto en Recibo / Orden
              </label>
              <input
                type="text"
                value={form.shop_supplies_label}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    shop_supplies_label: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. Cumplimiento PROFECO NOM-174-SCFI */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Garantías y Cumplimiento PROFECO (NOM-174-SCFI-2007)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              No. Registro Contrato RPCA (Opcional)
            </label>
            <input
              type="text"
              value={form.profeco_rpca_numero || ""}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, profeco_rpca_numero: e.target.value || null }))
              }
              placeholder="Ej. 1234-2026"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Garantía Mano de Obra (Días)
            </label>
            <input
              type="number"
              min={60}
              value={form.profeco_garantia_dias}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  profeco_garantia_dias: Math.max(1, Number(e.target.value) || 60),
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 tabular-nums"
            />
            <span className="text-[10px] text-slate-400">Estándar sugerido NOM-174: 60 días naturales.</span>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Garantía Mano de Obra (km)
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={form.profeco_garantia_km}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  profeco_garantia_km: Math.max(0, Number(e.target.value) || 3000),
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 tabular-nums"
            />
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">
            Pie de Página Personalizado en Recibos
          </label>
          <input
            type="text"
            value={form.recibo_pie_pagina || ""}
            onChange={(e) => setForm((prev) => ({ ...prev, recibo_pie_pagina: e.target.value || null }))}
            placeholder="Ej. Gracias por su preferencia. Garantía válida presentando este comprobante."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
        </div>
      </div>

      {/* 5. Plantillas WhatsApp */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <MessageSquare className="h-4 w-4 text-emerald-600" />
          Plantillas Propias de WhatsApp (Opcionales)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Mensaje de Cotización
            </label>
            <textarea
              rows={2}
              value={form.whatsapp_plantilla_cotizacion || ""}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, whatsapp_plantilla_cotizacion: e.target.value || null }))
              }
              placeholder="Hola {cliente}, te compartimos tus opciones de cotización para tu {vehiculo}..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 resize-none"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Mensaje de Vehículo Listo
            </label>
            <textarea
              rows={2}
              value={form.whatsapp_plantilla_orden_lista || ""}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, whatsapp_plantilla_orden_lista: e.target.value || null }))
              }
              placeholder="Hola {cliente}, tu {vehiculo} ya está listo para entrega en {taller}..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 resize-none"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
