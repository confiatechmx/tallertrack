"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, FileText, Loader2, ShieldCheck, ExternalLink, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { SAT_REGIMENES_FISCALES, SAT_USOS_CFDI } from "@/lib/facturapi";

interface AutofacturaLookup {
  taller: {
    nombre: string;
    logoUrl: string | null;
    colorPrimario: string;
  };
  orden: {
    id: string;
    folio: string | number;
    total: number;
    fecha: string;
  };
  autofacturaDisponible: boolean;
  dentroDePlazo: boolean;
  diasLimite: number;
  ivaFrontera: boolean;
  facturaExistente: {
    id: string;
    uuid_sat: string | null;
    serie: string | null;
    folio: string | null;
    rfc_receptor: string;
    total: number;
    verification_url: string | null;
    created_at: string;
  } | null;
}

function AutofacturaContent() {
  const searchParams = useSearchParams();
  const ordenId = searchParams.get("ordenId") || "";
  const folio = searchParams.get("folio") || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AutofacturaLookup | null>(null);

  const [rfc, setRfc] = useState("");
  const [razonSocial, setRazonSocial] = useState("");
  const [regimenFiscal, setRegimenFiscal] = useState("612");
  const [codigoPostal, setCodigoPostal] = useState("");
  const [usoCfdi, setUsoCfdi] = useState("G03");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function load() {
      if (!ordenId || !folio) {
        setError("Escanea el código QR de tu recibo para abrir el portal de autofacturación.");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/cfdi/autofactura?ordenId=${encodeURIComponent(ordenId)}&folio=${encodeURIComponent(folio)}`
        );
        const json = (await res.json()) as AutofacturaLookup & { error?: string };
        if (!res.ok) {
          setError(json.error || "No pudimos localizar tu nota de servicio.");
          return;
        }
        setData(json);
      } catch {
        setError("Error de conexión al consultar tu nota.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [ordenId, folio]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/cfdi/autofactura", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ordenId,
          folio,
          rfc,
          razonSocial,
          regimenFiscal,
          codigoPostal,
          usoCfdi,
          email,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        factura?: AutofacturaLookup["facturaExistente"];
      };
      if (!res.ok || !json.factura) {
        toast.error(json.error || "No se pudo timbrar tu factura.");
        return;
      }
      toast.success("¡Factura CFDI 4.0 emitida correctamente!");
      setData((prev) => (prev ? { ...prev, facturaExistente: json.factura! } : prev));
    } catch {
      toast.error("Error de red al emitir factura.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#1C3EFF]" />
          Consultando tu nota de servicio...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3 shadow-xs">
          <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
          <h1 className="text-base font-bold text-slate-900">Portal de Autofacturación</h1>
          <p className="text-xs text-slate-600 leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  const brandColor = data.taller.colorPrimario || "#1C3EFF";

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-lg mx-auto space-y-5">
        {/* Header del Taller */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Autofacturación CFDI 4.0
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 mt-0.5">{data.taller.nombre}</h1>
            <p className="text-xs text-slate-500 font-mono mt-1">
              Orden #{1000 + Number(data.orden.folio || 0)} · Total ${data.orden.total.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
            </p>
          </div>
          <div
            className="w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0"
            style={{ backgroundColor: brandColor }}
          >
            <FileText className="w-5 h-5" />
          </div>
        </div>

        {/* Factura ya emitida */}
        {data.facturaExistente ? (
          <div className="bg-white border border-emerald-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Factura CFDI 4.0 Timbrada</h2>
                <p className="text-xs text-slate-500">
                  RFC Receptor: <strong className="font-mono text-slate-800">{data.facturaExistente.rfc_receptor}</strong>
                </p>
              </div>
            </div>
            {data.facturaExistente.uuid_sat && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono break-all text-slate-700">
                UUID SAT: {data.facturaExistente.uuid_sat}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={`/api/cfdi/download?id=${encodeURIComponent(data.facturaExistente.id)}&format=pdf&ordenId=${encodeURIComponent(ordenId)}&folio=${encodeURIComponent(folio)}`}
                className="min-h-[48px] rounded-xl text-white text-xs font-bold flex items-center justify-center gap-2 transition-opacity hover:opacity-95"
                style={{ backgroundColor: brandColor }}
              >
                <FileText className="w-4 h-4" />
                Descargar PDF
              </a>
              <a
                href={`/api/cfdi/download?id=${encodeURIComponent(data.facturaExistente.id)}&format=xml&ordenId=${encodeURIComponent(ordenId)}&folio=${encodeURIComponent(folio)}`}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4 text-slate-500" />
                Descargar XML
              </a>
            </div>
            {data.facturaExistente.verification_url && (
              <a
                href={data.facturaExistente.verification_url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Verificar comprobante en SAT
              </a>
            )}
          </div>
        ) : !data.autofacturaDisponible ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 shadow-xs">
            <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
            <p className="text-sm font-bold text-slate-900">Autofacturación no disponible</p>
            <p className="text-xs text-slate-600">
              {!data.dentroDePlazo
                ? `El plazo límite de ${data.diasLimite} días para autofacturar esta nota ha vencido. Contacta al taller.`
                : "Este taller emite facturas directamente en mostrador."}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-900">Datos Fiscales del Receptor</h2>
              <p className="text-xs text-slate-500">
                Captura tus datos exactamente como aparecen en tu Constancia de Situación Fiscal (CSF).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">RFC *</label>
                <input
                  type="text"
                  required
                  minLength={12}
                  maxLength={13}
                  value={rfc}
                  onChange={(e) => setRfc(e.target.value.toUpperCase())}
                  placeholder="XAXX010101000"
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Código Postal *</label>
                <input
                  type="text"
                  required
                  maxLength={5}
                  value={codigoPostal}
                  onChange={(e) => setCodigoPostal(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="80000"
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Razón Social / Nombre Completo *
              </label>
              <input
                type="text"
                required
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                placeholder="Sin régimen societario (ej. CONFIATECH)"
                className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Régimen Fiscal *</label>
              <select
                value={regimenFiscal}
                onChange={(e) => setRegimenFiscal(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {SAT_REGIMENES_FISCALES.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Uso de CFDI *</label>
                <select
                  value={usoCfdi}
                  onChange={(e) => setUsoCfdi(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  {SAT_USOS_CFDI.map((u) => (
                    <option key={u.code} value={u.code}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Correo electrónico (opcional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="facturas@empresa.com"
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl text-white text-sm font-bold flex items-center justify-center gap-2 transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: brandColor }}
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {submitting ? "Timbrando CFDI 4.0..." : "Emitir Factura CFDI 4.0"}
            </button>

            <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Timbrado oficial SAT CFDI 4.0 ({data.ivaFrontera ? "IVA 8% Región Fronteriza" : "IVA 16%"}).
              </span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function AutofacturaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <Loader2 className="w-5 h-5 animate-spin text-[#1C3EFF]" />
        </div>
      }
    >
      <AutofacturaContent />
    </Suspense>
  );
}
