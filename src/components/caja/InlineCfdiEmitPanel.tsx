"use client";

import React, { useState } from "react";
import { Download, FileCheck2, FileText, Loader2, X } from "lucide-react";
import { toast } from "sonner";

interface InlineCfdiEmitPanelProps {
  orderId: string;
  orderFolio?: string | number;
  defaultNombre?: string;
  defaultRfc?: string;
  defaultEmail?: string;
  defaultCp?: string;
}

interface EmittedFactura {
  id: string;
  uuid_sat?: string | null;
  serie?: string | null;
  folio?: string | null;
}

export function InlineCfdiEmitPanel({
  orderId,
  orderFolio,
  defaultNombre = "",
  defaultRfc = "",
  defaultEmail = "",
  defaultCp = "",
}: InlineCfdiEmitPanelProps) {
  const [open, setOpen] = useState(false);
  const [rfc, setRfc] = useState(defaultRfc);
  const [razonSocial, setRazonSocial] = useState(defaultNombre);
  const [regimenFiscal, setRegimenFiscal] = useState("616");
  const [codigoPostal, setCodigoPostal] = useState(defaultCp);
  const [usoCfdi, setUsoCfdi] = useState("S01");
  const [email, setEmail] = useState(defaultEmail);
  const [submitting, setSubmitting] = useState(false);
  const [factura, setFactura] = useState<EmittedFactura | null>(null);

  const handleEmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRfc = rfc.trim().toUpperCase();
    const isGenericRfc = cleanRfc === "XAXX010101000";
    if (!cleanRfc || cleanRfc.length < 12 || !razonSocial.trim() || (!isGenericRfc && codigoPostal.trim().length !== 5)) {
      toast.error("Completa RFC (12-13 caracteres), Razón Social y CP (5 dígitos).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/cfdi/emit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "INDIVIDUAL",
          ordenId: orderId,
          customer: {
            rfc: rfc.trim().toUpperCase(),
            razonSocial: razonSocial.trim().toUpperCase(),
            regimenFiscal,
            codigoPostal: codigoPostal.trim(),
            email: email.trim() || undefined,
          },
          usoCfdi,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "No se pudo timbrar el CFDI 4.0.");
        return;
      }

      setFactura({
        id: json.factura?.id || json.id,
        uuid_sat: json.factura?.uuid_sat || json.uuid_sat,
        serie: json.factura?.serie,
        folio: json.factura?.folio,
      });
      toast.success("CFDI 4.0 timbrado correctamente ante el SAT.");
    } catch {
      toast.error("Error de red al timbrar CFDI 4.0.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition-colors cursor-pointer active:scale-95 shrink-0"
      >
        <FileText size={14} />
        {factura ? "Ver CFDI 4.0" : "Facturar CFDI 4.0"}
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 size={16} className="text-indigo-700" />
          <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wide">
            Timbrar CFDI 4.0 en Mostrador {orderFolio ? `· Orden #${orderFolio}` : ""}
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-white"
        >
          <X size={14} />
        </button>
      </div>

      {factura ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-emerald-900">
            <p className="font-bold">CFDI 4.0 Timbrado</p>
            <p className="font-mono text-[11px] opacity-85">
              UUID: {factura.uuid_sat || factura.id}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/cfdi/download?id=${encodeURIComponent(factura.id)}&format=pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <Download size={13} /> PDF
            </a>
            <a
              href={`/api/cfdi/download?id=${encodeURIComponent(factura.id)}&format=xml`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <Download size={13} /> XML
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={handleEmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                RFC Receptor *
              </label>
              <input
                type="text"
                required
                value={rfc}
                onChange={(e) => setRfc(e.target.value.toUpperCase())}
                placeholder="XAXX010101000"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Razón Social / Nombre Fiscal *
              </label>
              <input
                type="text"
                required
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value.toUpperCase())}
                placeholder="NOMBRE TAL COMO APARECE EN CONSTANCIA SAT"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                CP Fiscal *
              </label>
              <input
                type="text"
                required
                maxLength={5}
                value={codigoPostal}
                onChange={(e) => setCodigoPostal(e.target.value.replace(/\D/g, "").slice(0, 5))}
                placeholder="64000"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Régimen SAT
              </label>
              <select
                value={regimenFiscal}
                onChange={(e) => setRegimenFiscal(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="616">616 - Sin obligaciones</option>
                <option value="601">601 - General Ley PM</option>
                <option value="612">612 - Personas Físicas Act. Emp.</option>
                <option value="626">626 - RESICO</option>
                <option value="605">605 - Sueldos y Salarios</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Uso CFDI
              </label>
              <select
                value={usoCfdi}
                onChange={(e) => setUsoCfdi(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="G03">G03 - Gastos en general</option>
                <option value="S01">S01 - Sin efectos fiscales</option>
                <option value="G01">G01 - Adquisición de mercancías</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Correo (Opcional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="cliente@correo.com"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={submitting}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 active:scale-95"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <FileCheck2 size={14} />}
              Timbrar CFDI 4.0
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
