"use client";

import React from "react";
import { FileText, Plus } from "lucide-react";

export interface CajaChicaTabProps {
  movimientosCaja: any[];
  fondos: any[];
  onOpenNewMovimiento: () => void;
  onSelectTicketEvidence: (evidence: {
    evidenciaUrl: string;
    folio: string;
    proveedorNombre: string;
    descripcion: string;
    monto: number;
    fechaCompra?: string;
    fechaVencimientoGarantia?: string;
    estatusGarantia?: string;
  }) => void;
}

const INFLOW_TYPES = [
  "Fondo Inicial",
  "Ingreso Extra",
  "Reposición de Fondo",
  "Traspaso Entrada",
];

export function CajaChicaTab({
  movimientosCaja,
  fondos,
  onOpenNewMovimiento,
  onSelectTicketEvidence,
}: CajaChicaTabProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Movimientos de Caja Chica y Fondo de Gaveta ({movimientosCaja.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Entradas, salidas, devoluciones de refaccionaria y traspasos entre fondos
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewMovimiento}
            className="min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
          >
            <Plus size={16} /> Nuevo Movimiento
          </button>
        </div>

        {/* Tablet & Mobile (< 1024px): Touch Cards */}
        <div className="block lg:hidden divide-y divide-slate-100">
          {movimientosCaja.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Sin movimientos de caja chica registrados en este periodo.
            </div>
          ) : (
            movimientosCaja.map((m) => {
              const isInflow = INFLOW_TYPES.includes(m.tipo);
              const fObj = fondos.find((f) => f.id === m.caja_fondo_id);
              const cp = m.compras_proveedores?.[0];
              return (
                <div key={m.id} className="p-4 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs font-bold ${
                            isInflow ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {m.tipo}
                        </span>
                        {fObj && (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium ${
                              fObj.tipo === "OPERATIVO"
                                ? "bg-slate-100 text-slate-700"
                                : "bg-purple-50 text-purple-700"
                            }`}
                          >
                            {fObj.tipo === "OPERATIVO" ? "F1 Mostrador" : "F2 Reserva"}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-800">{m.concepto}</p>
                    </div>
                    <span
                      className={`font-mono text-base font-bold tabular-nums shrink-0 ${
                        isInflow ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {isInflow ? "+" : "-"}$
                      {Number(m.monto).toLocaleString("es-MX", {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    <span>
                      {m.metodo} · {m.responsable}
                    </span>
                    {cp?.evidencia_url && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectTicketEvidence({
                            evidenciaUrl: cp.evidencia_url,
                            folio: cp.folio_ticket_nota,
                            proveedorNombre: cp.proveedores?.nombre_comercial || "Proveedor",
                            descripcion: m.concepto,
                            monto: Number(cp.monto_costo || m.monto),
                            fechaCompra: cp.fecha_compra,
                            fechaVencimientoGarantia: cp.fecha_vencimiento_garantia,
                            estatusGarantia: cp.estatus_garantia,
                          })
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 active:scale-95"
                      >
                        <FileText size={13} className="text-emerald-600" />
                        Ticket #{cp.folio_ticket_nota}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop (>= 1024px): Dense Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Concepto</th>
                <th className="py-3 px-4">Método</th>
                <th className="py-3 px-4">Responsable</th>
                <th className="py-3 px-4 text-right">Monto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movimientosCaja.map((m) => {
                const isInflow = INFLOW_TYPES.includes(m.tipo);
                const fObj = fondos.find((f) => f.id === m.caja_fondo_id);
                return (
                  <tr key={m.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-2.5 px-4 font-bold">
                      <span
                        className={
                          isInflow
                            ? "text-emerald-700 font-semibold"
                            : "text-rose-700 font-semibold"
                        }
                      >
                        {m.tipo}
                      </span>
                      {fObj && (
                        <span
                          className={`ml-2 text-[10px] px-1.5 py-0.5 rounded font-mono font-medium ${
                            fObj.tipo === "OPERATIVO"
                              ? "bg-slate-100 text-slate-700"
                              : "bg-purple-50 text-purple-700"
                          }`}
                        >
                          {fObj.tipo === "OPERATIVO" ? "F1 Mostrador" : "F2 Reserva"}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 font-medium">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>{m.concepto}</span>
                        {m.compras_proveedores?.[0]?.evidencia_url && (
                          <button
                            type="button"
                            onClick={() => {
                              const cp = m.compras_proveedores[0];
                              onSelectTicketEvidence({
                                evidenciaUrl: cp.evidencia_url,
                                folio: cp.folio_ticket_nota,
                                proveedorNombre:
                                  cp.proveedores?.nombre_comercial || "Proveedor",
                                descripcion: m.concepto,
                                monto: Number(cp.monto_costo || m.monto),
                                fechaCompra: cp.fecha_compra,
                                fechaVencimientoGarantia: cp.fecha_vencimiento_garantia,
                                estatusGarantia: cp.estatus_garantia,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer transition-colors"
                            title="Ver comprobante de compra / garantía (Foto / PDF)"
                          >
                            <FileText size={10} className="text-emerald-600" />
                            Ticket #{m.compras_proveedores[0].folio_ticket_nota}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">{m.metodo}</td>
                    <td className="py-2.5 px-4 text-slate-500">{m.responsable}</td>
                    <td className="py-2.5 px-4 text-right font-bold tabular-nums">
                      <span className={isInflow ? "text-emerald-700" : "text-rose-700"}>
                        {isInflow ? "+" : "-"}$
                        {Number(m.monto).toLocaleString("es-MX", {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
