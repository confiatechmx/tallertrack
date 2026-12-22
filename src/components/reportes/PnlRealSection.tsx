"use client";

import React from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { RealPnlResult } from "@/lib/pnlEngine";

function fmtMxn(val: number): string {
  return `$${val.toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PnlRealSection({ pnl }: { pnl: RealPnlResult }) {
  const isPositive = pnl.utilidadNeta >= 0;

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            {isPositive ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600" />
            )}
            Estado de Resultados Real (P&amp;L — Utilidad Neta)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cálculo real basado en costos capturados, comisiones TPV, comisiones de técnicos y gastos de caja (sin márgenes estimados).
          </p>
        </div>

        <div
          className={`px-3.5 py-1.5 rounded-xl border text-xs font-mono font-bold tabular-nums ${
            isPositive
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          Margen Neto Real: {pnl.margenNetoPct.toFixed(1)}%
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Cascada P&L (7 cols) */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/70">
            <span className="font-bold text-slate-800">Ventas Brutas del Periodo</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {fmtMxn(pnl.ventasTotales)}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <span className="text-slate-600">(-) Costo Directo Real (COGS Refacciones + Llantas)</span>
            <span className="font-mono text-rose-700 tabular-nums">-{fmtMxn(pnl.cogsTotal)}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/50">
            <span className="font-bold text-slate-900">
              (=) Utilidad Bruta Real ({pnl.margenBrutoPct.toFixed(1)}%)
            </span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {fmtMxn(pnl.utilidadBruta)}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <span className="text-slate-600">(-) Comisiones Pasarela / TPV / MSI</span>
            <span className="font-mono text-rose-700 tabular-nums">-{fmtMxn(pnl.comisionesTpv)}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <span className="text-slate-600">(-) Comisiones de Técnicos / Mano de Obra</span>
            <span className="font-mono text-rose-700 tabular-nums">
              -{fmtMxn(pnl.comisionesMecanicos)}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <span className="text-slate-600">(-) Gastos Operativos / Caja Chica</span>
            <span className="font-mono text-rose-700 tabular-nums">
              -{fmtMxn(pnl.gastosOperativos)}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white rounded-b-xl">
            <span className="font-bold uppercase tracking-wider text-[11px]">
              (=) Utilidad Neta Real del Taller
            </span>
            <span className="font-mono text-base font-extrabold tabular-nums">
              {fmtMxn(pnl.utilidadNeta)}
            </span>
          </div>
        </div>

        {/* Margen por categoría (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Margen Bruto Real por Categoría
          </p>
          {pnl.categorias.map((cat) => (
            <div
              key={cat.categoria}
              className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">{cat.categoria}</span>
                <span className="font-mono font-bold text-[#1C3EFF] tabular-nums">
                  {cat.margenPct.toFixed(1)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1C3EFF]"
                  style={{ width: `${Math.min(100, Math.max(0, cat.margenPct))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                <span>Venta: {fmtMxn(cat.ventas)}</span>
                <span>COGS: {fmtMxn(cat.cogs)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
