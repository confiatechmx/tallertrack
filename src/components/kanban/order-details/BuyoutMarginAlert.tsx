"use client";

import React from "react";
import { AlertTriangle, ShieldAlert, TrendingUp } from "lucide-react";
import {
  evaluateBuyoutMargin,
  evaluateOrderBuyoutsMargin,
} from "@/lib/buyoutEngine";

interface BuyoutMarginBadgeProps {
  costoUnitario: number;
  precioUnitario: number;
  cantidad?: number;
  minHealthyMarginPct?: number;
  compact?: boolean;
}

export function BuyoutMarginBadge({
  costoUnitario,
  precioUnitario,
  cantidad = 1,
  minHealthyMarginPct = 15,
  compact = false,
}: BuyoutMarginBadgeProps) {
  if (!costoUnitario || costoUnitario <= 0) return null;
  const evalRes = evaluateBuyoutMargin(
    costoUnitario,
    precioUnitario,
    cantidad,
    minHealthyMarginPct
  );

  if (evalRes.severity === "saludable") {
    if (compact) return null;
    return (
      <span
        title={evalRes.message}
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
      >
        <TrendingUp className="h-3 w-3" />
        {evalRes.badgeLabel}
      </span>
    );
  }

  if (evalRes.severity === "critico") {
    return (
      <span
        title={evalRes.message}
        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700"
      >
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        {evalRes.badgeLabel}
      </span>
    );
  }

  return (
    <span
      title={evalRes.message}
      className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      {evalRes.badgeLabel}
    </span>
  );
}

interface OrderBuyoutMarginBannerProps {
  parts: Array<{
    costo_unitario?: number | null;
    precio_unitario?: number | null;
    cantidad?: number | null;
    es_cortesia?: boolean | null;
    estatus_aprobacion?: string | null;
  }>;
  minHealthyMarginPct?: number;
}

export function OrderBuyoutMarginBanner({
  parts,
  minHealthyMarginPct = 15,
}: OrderBuyoutMarginBannerProps) {
  const summary = evaluateOrderBuyoutsMargin(parts, minHealthyMarginPct);
  if (!summary.hasErosion) return null;

  const isCritical = summary.worstSeverity === "critico";

  return (
    <div
      className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
        isCritical
          ? "border-red-200 bg-red-50/90 text-red-900"
          : "border-amber-200 bg-amber-50/90 text-amber-900"
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isCritical ? (
          <ShieldAlert className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        )}
        <div className="space-y-0.5">
          <p className="text-xs sm:text-sm font-bold leading-snug">
            {isCritical
              ? `Alerta de pérdida en refacciones (${summary.partidasCriticas} partida${summary.partidasCriticas > 1 ? "s" : ""} sin margen o bajo costo)`
              : `Erosión de margen detectada (${summary.partidasAlerta} partida${summary.partidasAlerta > 1 ? "s" : ""} debajo del ${minHealthyMarginPct}%)`}
          </p>
          <p className="text-xs opacity-90">
            Costo refaccionaria: <strong className="font-mono">${summary.costoTotalBuyouts.toLocaleString("es-MX")}</strong> · Venta cliente:{" "}
            <strong className="font-mono">${summary.ventaTotalBuyouts.toLocaleString("es-MX")}</strong> · Margen neto:{" "}
            <strong className="font-mono">{summary.margenPromedioPorcentaje.toFixed(1)}%</strong>
          </p>
        </div>
      </div>
    </div>
  );
}
