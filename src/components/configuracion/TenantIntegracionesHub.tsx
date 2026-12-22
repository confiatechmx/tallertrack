"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileKey2,
  FileText,
  Loader2,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { SAT_REGIMENES_FISCALES, type CsdAlertLevel } from "@/lib/facturapi";
import { WhatsAppAndPosIntegrations } from "@/components/configuracion/WhatsAppAndPosIntegrations";

interface FiscalConfigResponse {
  facturapiConfigured: boolean;
  empresaNombre: string;
  empresaRfc: string;
  timbresMes: number;
  csdAlert: { level: CsdAlertLevel; daysLeft: number | null };
  config: {
    facturapi_org_id: string | null;
    modo: "TEST" | "LIVE";
    rfc: string | null;
    razon_social: string | null;
    regimen_fiscal: string | null;
    codigo_postal: string | null;
    serie_cfdi: string;
    iva_frontera: boolean;
    csd_cargado: boolean;
    csd_no_certificado: string | null;
    csd_vigencia_hasta: string | null;
    autofactura_activa: boolean;
    autofactura_dias_limite: number;
  } | null;
  facturas: Array<{
    id: string;
    tipo: string;
    uuid_sat: string | null;
    serie: string | null;
    folio: string | null;
    rfc_receptor: string;
    razon_social_receptor: string;
    total: number;
    estatus: string;
    modo: string;
    verification_url: string | null;
    created_at: string;
  }>;
}

const CSD_BADGE: Record<CsdAlertLevel, { label: string; className: string }> = {
  OK: { label: "CSD Vigente", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  WARNING_30D: { label: "Vence en <30 días", className: "bg-amber-50 text-amber-800 border-amber-200" },
  WARNING_15D: { label: "Vence en <15 días", className: "bg-amber-50 text-amber-800 border-amber-200" },
  CRITICAL_7D: { label: "Vence en <7 días", className: "bg-rose-50 text-rose-700 border-rose-200" },
  EXPIRED: { label: "CSD Vencido", className: "bg-rose-50 text-rose-700 border-rose-200" },
  MISSING: { label: "Sin CSD cargado", className: "bg-slate-100 text-slate-600 border-slate-200" },
};

export function TenantIntegracionesHub() {
  const [data, setData] = useState<FiscalConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingFiscal, setSavingFiscal] = useState(false);
  const [uploadingCsd, setUploadingCsd] = useState(false);
  const [emittingGlobal, setEmittingGlobal] = useState(false);

  // Fiscal form
  const [rfc, setRfc] = useState("");
  const [razonSocial, setRazonSocial] = useState("");
  const [regimenFiscal, setRegimenFiscal] = useState("601");
  const [codigoPostal, setCodigoPostal] = useState("");
  const [serieCfdi, setSerieCfdi] = useState("TT");
  const [ivaFrontera, setIvaFrontera] = useState(false);
  const [modo, setModo] = useState<"TEST" | "LIVE">("TEST");
  const [autofacturaActiva, setAutofacturaActiva] = useState(true);
  const [autofacturaDias, setAutofacturaDias] = useState(30);

  // CSD upload form
  const [cerFile, setCerFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [csdPassword, setCsdPassword] = useState("");

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/fiscal");
      if (!res.ok) return;
      const json = (await res.json()) as FiscalConfigResponse;
      setData(json);
      setRfc(json.config?.rfc || json.empresaRfc || "");
      setRazonSocial(json.config?.razon_social || json.empresaNombre || "");
      setRegimenFiscal(json.config?.regimen_fiscal || "601");
      setCodigoPostal(json.config?.codigo_postal || "");
      setSerieCfdi(json.config?.serie_cfdi || "TT");
      setIvaFrontera(Boolean(json.config?.iva_frontera));
      setModo(json.config?.modo === "LIVE" ? "LIVE" : "TEST");
      setAutofacturaActiva(json.config?.autofactura_activa !== false);
      setAutofacturaDias(json.config?.autofactura_dias_limite || 30);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveFiscal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFiscal(true);
    try {
      const res = await fetch("/api/integrations/fiscal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rfc,
          razon_social: razonSocial,
          regimen_fiscal: regimenFiscal,
          codigo_postal: codigoPostal,
          serie_cfdi: serieCfdi,
          iva_frontera: ivaFrontera,
          modo,
          autofactura_activa: autofacturaActiva,
          autofactura_dias_limite: autofacturaDias,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; facturapiSynced?: boolean };
      if (!res.ok) {
        toast.error(json.error || "No se pudo guardar la configuración fiscal.");
        return;
      }
      toast.success(
        json.facturapiSynced
          ? "Datos fiscales guardados y sincronizados con Facturapi."
          : "Datos fiscales guardados localmente."
      );
      await loadData();
    } catch {
      toast.error("Error de red al guardar datos fiscales.");
    } finally {
      setSavingFiscal(false);
    }
  };

  const handleUploadCsd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cerFile || !keyFile || !csdPassword) {
      toast.error("Selecciona los archivos .cer, .key e ingresa la contraseña de tu CSD.");
      return;
    }
    setUploadingCsd(true);
    try {
      const form = new FormData();
      form.append("cer", cerFile);
      form.append("key", keyFile);
      form.append("password", csdPassword);

      const res = await fetch("/api/integrations/fiscal/csd", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudieron cargar los sellos CSD.");
        return;
      }
      toast.success("Sellos digitales CSD validados y cargados en la Bóveda Fiscal.");
      setCerFile(null);
      setKeyFile(null);
      setCsdPassword("");
      await loadData();
    } catch {
      toast.error("Error de red al subir sellos CSD.");
    } finally {
      setUploadingCsd(false);
    }
  };

  const handleEmitFacturaGlobal = async () => {
    setEmittingGlobal(true);
    try {
      const res = await fetch("/api/cfdi/emit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "GLOBAL", globalPeriodicity: "month" }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; uuid?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudo emitir la Factura Global.");
        return;
      }
      toast.success(`Factura Global timbrada${json.uuid ? ` (UUID: ${json.uuid.slice(0, 8)}...)` : ""}.`);
      await loadData();
    } catch {
      toast.error("Error de red al timbrar Factura Global.");
    } finally {
      setEmittingGlobal(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200/80 rounded-2xl p-8 flex items-center justify-center gap-3 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#1C3EFF]" />
        Cargando Hub de Integraciones...
      </div>
    );
  }

  const csdBadge = CSD_BADGE[data?.csdAlert.level || "MISSING"];

  return (
    <div className="space-y-5">
      {/* 1. Tarjetas resumen del Hub de Integraciones */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileKey2 className="w-4 h-4 text-[#1C3EFF]" />
              <span className="text-xs font-bold text-slate-900">SAT CFDI 4.0 (Facturapi)</span>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${csdBadge.className}`}>
              {csdBadge.label}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Timbres del mes: <strong className="font-mono text-slate-800">{data?.timbresMes || 0}</strong> · Modo{" "}
            <strong className="font-mono text-slate-800">{modo}</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold text-slate-900">WhatsApp Business</span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
              wa.me Activo ($0)
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Modelo Dual: wa.me ($0) en Starter y Meta WABA propio en Pro/Enterprise.
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-sky-600" />
              <span className="text-xs font-bold text-slate-900">Terminales POS</span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-sky-50 text-sky-700 border-sky-200">
              Mercado Pago Point
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Envío de monto directo a terminal física Point y conciliación automática.
          </p>
        </div>
      </div>

      {/* 2. Configuración Fiscal & Bóveda CSD */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Formulario Datos Fiscales (7 cols) */}
        <form
          onSubmit={handleSaveFiscal}
          className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#1C3EFF]" />
                Datos Fiscales del Taller (CFDI 4.0)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Organización fiscal aislada para tu taller con autofacturación QR y soporte de IVA Frontera.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">RFC Emisor *</label>
              <input
                type="text"
                required
                minLength={12}
                maxLength={13}
                value={rfc}
                onChange={(e) => setRfc(e.target.value.toUpperCase())}
                placeholder="ABC123456789"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Código Postal SAT *</label>
              <input
                type="text"
                required
                maxLength={5}
                value={codigoPostal}
                onChange={(e) => setCodigoPostal(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="80000"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Razón Social SAT *</label>
            <input
              type="text"
              required
              value={razonSocial}
              onChange={(e) => setRazonSocial(e.target.value)}
              placeholder="Ej. CENTRO LLANTERO DEL PACIFICO"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs uppercase focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Régimen Fiscal</label>
              <select
                value={regimenFiscal}
                onChange={(e) => setRegimenFiscal(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {SAT_REGIMENES_FISCALES.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Serie CFDI</label>
              <input
                type="text"
                value={serieCfdi}
                maxLength={10}
                onChange={(e) => setSerieCfdi(e.target.value.toUpperCase())}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          {/* Toggles: IVA 8% Frontera, Autofactura QR y Modo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={ivaFrontera}
                onChange={(e) => setIvaFrontera(e.target.checked)}
                className="mt-0.5 accent-[#1C3EFF]"
              />
              <div>
                <p className="text-xs font-bold text-slate-900">IVA 8% Región Fronteriza</p>
                <p className="text-[11px] text-slate-500">Aplica estímulo fiscal 8% en lugar de 16%.</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={autofacturaActiva}
                onChange={(e) => setAutofacturaActiva(e.target.checked)}
                className="mt-0.5 accent-[#1C3EFF]"
              />
              <div>
                <p className="text-xs font-bold text-slate-900">Autofacturación QR en Recibo</p>
                <p className="text-[11px] text-slate-500">El cliente escanea su ticket y timbra solo.</p>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs">
              <button
                type="button"
                onClick={() => setModo("TEST")}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  modo === "TEST" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                }`}
              >
                Pruebas (Sandbox)
              </button>
              <button
                type="button"
                onClick={() => setModo("LIVE")}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  modo === "LIVE" ? "bg-white text-emerald-700 shadow-xs" : "text-slate-500"
                }`}
              >
                Producción (SAT Live)
              </button>
            </div>

            <button
              type="submit"
              disabled={savingFiscal}
              className="min-h-[44px] px-5 rounded-xl bg-[#1C3EFF] hover:bg-[#1532D4] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {savingFiscal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Guardar datos fiscales
            </button>
          </div>
        </form>

        {/* Bóveda Fiscal CSD (5 cols) */}
        <form
          onSubmit={handleUploadCsd}
          className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4"
        >
          <div className="space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Bóveda de Sellos Digitales (CSD)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tus archivos `.cer` y `.key` se envían cifrados directo al PAC. Jamás guardamos tu contraseña.
              </p>
            </div>

            {data?.config?.csd_cargado && (
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  Sello CSD activo
                </div>
                {data.config.csd_no_certificado && (
                  <p className="text-[11px] font-mono text-emerald-700">
                    No. Certificado: {data.config.csd_no_certificado}
                  </p>
                )}
                {data.config.csd_vigencia_hasta && (
                  <p className="text-[11px] text-emerald-700">
                    Vigencia hasta:{" "}
                    {new Date(data.config.csd_vigencia_hasta).toLocaleDateString("es-MX")}
                    {data.csdAlert.daysLeft !== null ? ` (${data.csdAlert.daysLeft} días)` : ""}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Certificado (.cer)
                </label>
                <input
                  type="file"
                  accept=".cer"
                  onChange={(e) => setCerFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Llave privada (.key)
                </label>
                <input
                  type="file"
                  accept=".key"
                  onChange={(e) => setKeyFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Contraseña del CSD
                </label>
                <input
                  type="password"
                  value={csdPassword}
                  onChange={(e) => setCsdPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={uploadingCsd}
            className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {uploadingCsd ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {data?.config?.csd_cargado ? "Renovar Sellos CSD" : "Cargar y Validar CSD"}
          </button>
        </form>
      </div>

      {/* 3. Historial de CFDIs + Factura Global */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1C3EFF]" />
              Comprobantes Emitidos (CFDI 4.0)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Últimos 20 timbrados individuales y Facturas Globales al público en general.
            </p>
          </div>

          <button
            type="button"
            disabled={emittingGlobal}
            onClick={handleEmitFacturaGlobal}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-900 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {emittingGlobal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Receipt className="w-3.5 h-3.5 text-[#1C3EFF]" />}
            Emitir Factura Global del Mes
          </button>
        </div>

        {!data?.facturas?.length ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Aún no hay CFDIs emitidos para este taller.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Receptor</th>
                  <th className="py-2 pr-3">UUID SAT</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.facturas.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">
                      {new Date(f.created_at).toLocaleDateString("es-MX")}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        {f.tipo} · {f.modo}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-slate-900">{f.razon_social_receptor}</div>
                      <div className="text-[10px] font-mono text-slate-500">{f.rfc_receptor}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">
                      {f.uuid_sat ? `${f.uuid_sat.slice(0, 14)}…` : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono font-bold text-slate-900">
                      ${Number(f.total || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2.5">
                        <a
                          href={`/api/cfdi/download?id=${encodeURIComponent(f.id)}&format=pdf`}
                          className="text-slate-700 font-bold hover:text-[#1C3EFF] hover:underline"
                        >
                          PDF
                        </a>
                        <a
                          href={`/api/cfdi/download?id=${encodeURIComponent(f.id)}&format=xml`}
                          className="text-slate-700 font-bold hover:text-[#1C3EFF] hover:underline"
                        >
                          XML
                        </a>
                        {f.verification_url && (
                          <a
                            href={f.verification_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#1C3EFF] font-bold hover:underline"
                          >
                            SAT <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* 4. WhatsApp Modelo Dual + Terminal POS Mercado Pago Point */}
      <WhatsAppAndPosIntegrations />
    </div>
  );
}
