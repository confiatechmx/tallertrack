"use client";

import React from "react";
import { LiquidacionSemanalPanel } from "@/components/caja/LiquidacionSemanalPanel";

export interface CajaComisionesTabProps {
  resumenMecanicos: Array<{
    id: string;
    nombre: string;
    comision_porcentaje?: number | null;
    totalHoras: number;
    totalComision: number;
  }>;
  selectedMecanicoId: string;
  onSelectMecanico: (id: string) => void;
  filteredDesgloseMecanicos: Array<{
    id: string;
    mecanicoNombre: string;
    folio?: number;
    servicioNombre: string;
    horas: number;
    comision: number;
  }>;
}

export function CajaComisionesTab({
  resumenMecanicos,
  selectedMecanicoId,
  onSelectMecanico,
  filteredDesgloseMecanicos,
}: CajaComisionesTabProps) {
  return (
    <div className="flex flex-col gap-6">
      <LiquidacionSemanalPanel />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {resumenMecanicos.map((m) => {
          const isSelected = selectedMecanicoId === m.id;
          return (
            <button
              type="button"
              key={m.id}
              onClick={() => onSelectMecanico(isSelected ? "ALL" : m.id)}
              className={`min-h-[96px] text-left cursor-pointer rounded-xl p-4 border transition-all bg-white shadow-xs active:scale-[0.99] ${
                isSelected
                  ? "border-primary ring-2 ring-primary/20"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 text-sm truncate">
                  {m.nombre}
                </h3>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded shrink-0">
                  {Number(m.comision_porcentaje || 25)}%
                </span>
              </div>
              <div className="flex justify-between items-center text-xs mt-3 pt-3 border-t border-slate-100">
                <span className="text-slate-500">
                  {m.totalHoras.toFixed(1)} hrs facturadas
                </span>
                <span className="font-mono font-bold text-emerald-600 text-sm">
                  ${m.totalComision.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Desglose de Mano de Obra y Comisiones ({filteredDesgloseMecanicos.length})
          </h2>
        </div>

        {/* Tablet & Mobile (< 1024px): Touch Cards */}
        <div className="block lg:hidden divide-y divide-slate-100">
          {filteredDesgloseMecanicos.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Sin comisiones registradas para este filtro.
            </div>
          ) : (
            filteredDesgloseMecanicos.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">
                      #{1000 + Number(item.folio || 1)}
                    </span>
                    <span className="font-bold text-sm text-slate-900 truncate">
                      {item.mecanicoNombre}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate">{item.servicioNombre}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-bold text-emerald-600 tabular-nums">
                    ${item.comision.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500">{item.horas}h</p>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop (>= 1024px): Dense Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Técnico</th>
                <th className="py-2.5 px-4">Orden</th>
                <th className="py-2.5 px-4">Servicio</th>
                <th className="py-2.5 px-4 text-center">Horas</th>
                <th className="py-2.5 px-4 text-right">Comisión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDesgloseMecanicos.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 px-4 font-bold text-slate-900">
                    {item.mecanicoNombre}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-bold text-primary">
                    #{1000 + Number(item.folio || 1)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{item.servicioNombre}</td>
                  <td className="py-2.5 px-4 text-center font-bold text-slate-500">
                    {item.horas}h
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-emerald-600 tabular-nums">
                    ${item.comision.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
