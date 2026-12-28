"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Clock } from "lucide-react";
import { useTenant } from "@/context/TenantContext";
import { CxcCxpService } from "@/services/cxcCxpService";
import type { CxpAlertsSummary } from "@/lib/cxcCxpEngine";

interface AlertasCxpBannerProps {
  compact?: boolean;
}

export function AlertasCxpBanner({ compact = false }: AlertasCxpBannerProps) {
  const { empresa } = useTenant();
  const [summary, setSummary] = useState<CxpAlertsSummary | null>(null);

  useEffect(() => {
    if (!empresa?.id) return;
    let active = true;
    CxcCxpService.obtenerAlertasCxp(empresa.id).then((res) => {
      if (active) setSummary(res);
    });
    return () => {
      active = false;
    };
  }, [empresa?.id]);

  if (!summary || summary.alertasUrgentes.length === 0) return null;

  const hasOverdue = summary.countVencidas > 0;

  return (
    <div
      className={`rounded-2xl border p-4 shadow-xs space-y-3 ${
        hasOverdue
          ? "border-rose-200 bg-rose-50/80 text-rose-950"
          : "border-amber-200 bg-amber-50/80 text-amber-950"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          {hasOverdue ? (
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <Clock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-xs sm:text-sm font-bold">
              {hasOverdue
                ? `Alertas CxP: ${summary.countVencidas} factura(s) de proveedores vencidas ($${summary.montoVencido.toLocaleString("es-MX")} MXN)`
                : `CxP por vencer en los próximos 5 días: ${summary.countPorVencer} ticket(s) ($${summary.montoPorVencer.toLocaleString("es-MX")} MXN)`}
            </p>
            <p className="text-[11px] opacity-85">
              Deuda total CxP con refaccionarias:{" "}
              <strong className="font-mono">
                ${summary.totalDeudaCxP.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
              </strong>
              {summary.countPorVencer > 0 && hasOverdue
                ? ` · Además ${summary.countPorVencer} por vencer ($${summary.montoPorVencer.toLocaleString("es-MX")})`
                : ""}
            </p>
          </div>
        </div>

        <Link
          href="/proveedores"
          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold shrink-0 ${
            hasOverdue
              ? "bg-rose-700 hover:bg-rose-800 text-white"
              : "bg-amber-700 hover:bg-amber-800 text-white"
          }`}
        >
          Ir a Pagar CxP <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {!compact && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
          {summary.alertasUrgentes.slice(0, 6).map((a) => (
            <div
              key={a.id}
              className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2 text-xs flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-bold text-slate-900 truncate">{a.proveedorNombre}</p>
                <p className="text-[11px] text-slate-500 truncate">
                  Nota #{a.folioTicket} ·{" "}
                  {a.diasParaVencer < 0
                    ? `Vencida hace ${Math.abs(a.diasParaVencer)}d`
                    : a.diasParaVencer === 0
                      ? "Vence HOY"
                      : `Vence en ${a.diasParaVencer}d`}
                </p>
              </div>
              <span
                className={`font-mono font-bold shrink-0 ${
                  a.severity === "VENCIDA" ? "text-rose-700" : "text-amber-700"
                }`}
              >
                ${a.montoSaldoPendiente.toLocaleString("es-MX")}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
