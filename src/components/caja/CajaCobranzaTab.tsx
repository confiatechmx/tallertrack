"use client";

import React from "react";
import { CxcFlotillasPanel } from "@/components/caja/CxcFlotillasPanel";
import {
  AlertCircle,
  Banknote,
  Coins,
  CreditCard,
  Eye,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Plus,
  Printer,
  Receipt,
} from "lucide-react";

export interface CajaCobranzaTabProps {
  historialTurnos: any[];
  turnoActivo: any | null;
  loading: boolean;
  descargandoExcelTurnoId: string | null;
  efectivoEnGaveta: number;
  entradasCajaEfectivo: number;
  salidasCajaEfectivo: number;
  cobrosTransferencia: number;
  cobrosTPV: number;
  comisionesPasarelaTotal: number;
  cobrosBNPL: number;
  totalPorCobrar: number;
  cuentasPorCobrar: any[];
  pagos: any[];
  ordenes: any[];
  onRefresh: () => void;
  onOpenAuditoriaTurno: (turnoId: string) => void;
  onOpenProveedorEvidence: () => void;
  onExportHistorialCSV: () => void;
  onDescargaDirectaExcel: (turno: any) => void;
  onOpenTicketCierre: (data: any) => void;
  onLoadOrderInPos: (orderId: string) => void;
  onOpenReceipt: (order: any, payment: any) => void;
  onRequestCancelPago: (pago: any) => void;
}

export function CajaCobranzaTab({
  historialTurnos,
  turnoActivo,
  loading,
  descargandoExcelTurnoId,
  efectivoEnGaveta,
  entradasCajaEfectivo,
  salidasCajaEfectivo,
  cobrosTransferencia,
  cobrosTPV,
  comisionesPasarelaTotal,
  cobrosBNPL,
  totalPorCobrar,
  cuentasPorCobrar,
  pagos,
  ordenes,
  onRefresh,
  onOpenAuditoriaTurno,
  onOpenProveedorEvidence,
  onExportHistorialCSV,
  onDescargaDirectaExcel,
  onOpenTicketCierre,
  onLoadOrderInPos,
  onOpenReceipt,
  onRequestCancelPago,
}: CajaCobranzaTabProps) {
  return (
    <div className="flex flex-col gap-6">
      {/* Historial de Turnos y Cortes de Caja (Cierre Z) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Receipt size={16} className="text-emerald-600" />
              Historial de Turnos y Cortes de Caja (Cierre Z) ({historialTurnos.length})
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Auditoría inmutable de cierres, arqueos de gaveta, remesas y desviaciones
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {turnoActivo && (
              <button
                type="button"
                onClick={() => onOpenAuditoriaTurno(turnoActivo.id)}
                className="min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer active:scale-95"
              >
                <FileSpreadsheet size={14} />
                <span>Reporte del Turno en Vivo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-[36px] p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors shadow-xs cursor-pointer inline-flex items-center justify-center"
              title="Actualizar historial de cortes"
            >
              <Loader2 size={15} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onOpenProveedorEvidence}
              className="min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Plus size={14} className="text-primary" />
              <span>Evidencia Proveedor</span>
            </button>
            {historialTurnos.length > 0 && (
              <button
                type="button"
                onClick={onExportHistorialCSV}
                className="min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0 shadow-xs cursor-pointer"
              >
                <FileSpreadsheet size={14} className="text-emerald-600" />
                <span>Exportar CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Tablet & Mobile (< 1024px): Turno Cards */}
        <div className="block lg:hidden divide-y divide-slate-100">
          {historialTurnos.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-400">
              No hay turnos cerrados en el historial de esta sucursal.
            </div>
          ) : (
            historialTurnos.map((t) => {
              const f1Dec = Number(t.monto_cierre_declarado_f1 ?? t.monto_apertura_fondo1);
              const dif1 = Number(t.diferencia_f1 || 0);
              const isCuadrado = Math.abs(dif1) <= 10;
              const fApertura = new Date(t.fecha_apertura).toLocaleDateString("es-MX", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              });
              const fCierre = t.fecha_cierre
                ? new Date(t.fecha_cierre).toLocaleTimeString("es-MX", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : null;

              return (
                <div key={t.id} className="p-4 space-y-3 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{fApertura}</p>
                      <p className="text-xs text-slate-500">
                        {fCierre ? `Cierre: ${fCierre}` : "Turno Abierto"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                          isCuadrado
                            ? "bg-emerald-100 text-emerald-800"
                            : dif1 > 0
                              ? "bg-blue-100 text-blue-800"
                              : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {isCuadrado
                          ? "✓ Cuadrado"
                          : dif1 > 0
                            ? `+${dif1.toFixed(2)}`
                            : `-${Math.abs(dif1).toFixed(2)}`}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-1 rounded ${
                          t.estado === "ABIERTO"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {t.estado}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Fondo 1</span>
                      <span className="font-mono font-bold text-slate-900">
                        ${f1Dec.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Fondo 2</span>
                      <span className="font-mono font-bold text-slate-900">
                        ${Number(t.monto_cierre_declarado_f2 ?? t.monto_apertura_fondo2).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-500 block">Remesa</span>
                      <span className="font-mono font-bold text-slate-900">
                        ${Number(t.monto_remesa_retirada || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAuditoriaTurno(t.id)}
                      className="min-h-[44px] flex-1 text-xs font-bold text-blue-700 inline-flex items-center justify-center gap-1.5 bg-blue-50 border border-blue-200 px-3 rounded-lg active:scale-95"
                    >
                      <Eye size={14} /> Ver Cierre
                    </button>
                    <button
                      type="button"
                      onClick={() => onDescargaDirectaExcel(t)}
                      disabled={descargandoExcelTurnoId === t.id}
                      className="min-h-[44px] flex-1 text-xs font-bold text-emerald-700 inline-flex items-center justify-center gap-1.5 bg-emerald-50 border border-emerald-200 px-3 rounded-lg disabled:opacity-50 active:scale-95"
                    >
                      {descargandoExcelTurnoId === t.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <FileSpreadsheet size={14} />
                      )}
                      Excel
                    </button>
                    {(t.estado === "CERRADO" || t.estado === "AUDITADO") && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenTicketCierre({
                            turno_id: t.id,
                            declaradoF1: t.monto_cierre_declarado_f1,
                            declaradoF2: t.monto_cierre_declarado_f2,
                            teoricoF1: t.monto_cierre_teorico_f1,
                            teoricoF2: t.monto_cierre_teorico_f2,
                            diferenciaF1: t.diferencia_f1,
                            diferenciaF2: t.diferencia_f2,
                            remesa: t.monto_remesa_retirada,
                            fondoSiguiente: t.monto_fondo_siguiente_f1,
                            resumenTeorico: t.snapshot_resumen,
                            justificacion_descuadre: t.justificacion_descuadre,
                          })
                        }
                        className="min-h-[44px] px-3 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 bg-slate-100 rounded-lg active:scale-95"
                      >
                        <Printer size={14} /> 80mm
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
                <th className="py-3 px-4">Fecha Apertura / Cierre</th>
                <th className="py-3 px-4">Fondo 1 (Operativo)</th>
                <th className="py-3 px-4">Fondo 2 (Reserva)</th>
                <th className="py-3 px-4 text-center">Variación</th>
                <th className="py-3 px-4 text-right">Remesa Retirada</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {historialTurnos.length > 0 ? (
                historialTurnos.map((t) => {
                  const f1Dec = Number(t.monto_cierre_declarado_f1 ?? t.monto_apertura_fondo1);
                  const dif1 = Number(t.diferencia_f1 || 0);
                  const isCuadrado = Math.abs(dif1) <= 10;
                  const fApertura = new Date(t.fecha_apertura).toLocaleDateString("es-MX", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  const fCierre = t.fecha_cierre
                    ? new Date(t.fecha_cierre).toLocaleTimeString("es-MX", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : null;

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900 block">{fApertura}</span>
                        <span className="text-[10px] text-slate-400">
                          {fCierre ? `Cierre: ${fCierre}` : "Turno Abierto"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold tabular-nums block">
                          ${f1Dec.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Inicial: ${Number(t.monto_apertura_fondo1).toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold tabular-nums block">
                          ${Number(t.monto_cierre_declarado_f2 ?? t.monto_apertura_fondo2).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Inicial: ${Number(t.monto_apertura_fondo2).toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isCuadrado
                              ? "bg-emerald-100 text-emerald-800"
                              : dif1 > 0
                                ? "bg-blue-100 text-blue-800"
                                : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {isCuadrado
                            ? "✓ Cuadrado"
                            : dif1 > 0
                              ? `+${dif1.toFixed(2)}`
                              : `-${Math.abs(dif1).toFixed(2)}`}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                        ${Number(t.monto_remesa_retirada || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            t.estado === "ABIERTO"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {t.estado}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenAuditoriaTurno(t.id)}
                            className="text-[11px] font-bold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 cursor-pointer bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-md transition-colors"
                            title="Ver Auditoría, Desglose de Ventas, Bancos y Comisiones en Pantalla"
                          >
                            <Eye size={12} />
                            <span>Ver Cierre / Detalle</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDescargaDirectaExcel(t)}
                            disabled={descargandoExcelTurnoId === t.id}
                            className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-1 cursor-pointer bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-md transition-colors disabled:opacity-50"
                            title="Descargar libro Excel formateado (.xlsx)"
                          >
                            {descargandoExcelTurnoId === t.id ? (
                              <Loader2 size={12} className="animate-spin text-emerald-700" />
                            ) : (
                              <FileSpreadsheet size={12} className="text-emerald-700" />
                            )}
                            <span>
                              {descargandoExcelTurnoId === t.id
                                ? "Descargando..."
                                : "Descargar Excel"}
                            </span>
                          </button>
                          {(t.estado === "CERRADO" || t.estado === "AUDITADO") && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenTicketCierre({
                                  turno_id: t.id,
                                  declaradoF1: t.monto_cierre_declarado_f1,
                                  declaradoF2: t.monto_cierre_declarado_f2,
                                  teoricoF1: t.monto_cierre_teorico_f1,
                                  teoricoF2: t.monto_cierre_teorico_f2,
                                  diferenciaF1: t.diferencia_f1,
                                  diferenciaF2: t.diferencia_f2,
                                  remesa: t.monto_remesa_retirada,
                                  fondoSiguiente: t.monto_fondo_siguiente_f1,
                                  resumenTeorico: t.snapshot_resumen,
                                  justificacion_descuadre: t.justificacion_descuadre,
                                })
                              }
                              className="text-[11px] font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-md transition-colors"
                              title="Imprimir Ticket Térmico Corte Z (80mm)"
                            >
                              <Printer size={12} />
                              <span>Ticket 80mm</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-slate-400">
                    No hay turnos cerrados en el historial de esta sucursal.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Efectivo en Gaveta
            </span>
            <Banknote size={18} className="text-emerald-600" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              ${efectivoEnGaveta.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
            </span>
            <p className="text-[11px] text-slate-500 mt-1">
              Fondo: ${entradasCajaEfectivo.toLocaleString("es-MX")} • Gastos: -$
              {salidasCajaEfectivo.toLocaleString("es-MX")}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Transferencias SPEI
            </span>
            <Landmark size={18} className="text-blue-600" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              ${cobrosTransferencia.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
            </span>
            <p className="text-[11px] text-slate-500 mt-1">Sin comisión bancaria (0%)</p>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Terminal TPV / Tarjetas
            </span>
            <CreditCard size={18} className="text-indigo-600" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              ${cobrosTPV.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
            </span>
            <p className="text-[11px] text-slate-500 mt-1">
              Comisión: -$
              {comisionesPasarelaTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-purple-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">
              BNPL (Kueski / Atrato)
            </span>
            <Coins size={18} className="text-purple-600" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold text-purple-600 tabular-nums">
              ${cobrosBNPL.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
            </span>
            <p className="text-[11px] text-slate-500 mt-1">Financiamiento en quincenas/meses</p>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-rose-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">
              Cuentas por Cobrar
            </span>
            <AlertCircle size={18} className="text-rose-600" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold text-rose-600 tabular-nums">
              ${totalPorCobrar.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
            </span>
            <p className="text-[11px] text-slate-500 mt-1">
              En {cuentasPorCobrar.length} órdenes abiertas
            </p>
          </div>
        </div>
      </div>

      {/* Antigüedad de Saldos CxC — Clientes y Flotillas */}
      <CxcFlotillasPanel
        cuentasPorCobrar={cuentasPorCobrar}
        onLoadOrderInPos={onLoadOrderInPos}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Cuentas por Cobrar */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Cuentas por Cobrar ({cuentasPorCobrar.length})
            </h2>
          </div>

          {/* Tablet Cards (< 1024px) */}
          <div className="block lg:hidden divide-y divide-slate-100">
            {cuentasPorCobrar.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-bold text-sm text-slate-900 truncate">
                    #{1000 + Number(c.folio || 1)} • {c.vehiculos?.marca} {c.vehiculos?.modelo}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {c.vehiculos?.placas} • {c.vehiculos?.clientes?.nombre}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-bold text-rose-600 tabular-nums">
                    ${c.saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLoadOrderInPos(c.id)}
                    className="min-h-[44px] px-3.5 rounded-lg bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold active:scale-95"
                  >
                    Cobrar
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table (>= 1024px) */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Orden / Vehículo</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Saldo Pendiente</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {cuentasPorCobrar.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 block">
                        #{1000 + Number(c.folio || 1)} • {c.vehiculos?.marca} {c.vehiculos?.modelo}
                      </span>
                      <span className="text-xs text-slate-500">
                        {c.vehiculos?.placas} • {c.vehiculos?.clientes?.nombre}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {c.estado}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-rose-600 tabular-nums">
                      ${c.saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onLoadOrderInPos(c.id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        Cargar en POS
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Historial de Pagos con Auditoría */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Historial de Pagos Registrados ({pagos.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Orden / Método</th>
                  <th className="py-2.5 px-3 text-right">Monto</th>
                  <th className="py-2.5 px-3 text-right">Auditoría</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagos.map((p) => {
                  const isCancelled = Boolean(p.deleted_at);
                  const ord = p.ordenes_servicio;
                  return (
                    <tr key={p.id} className={isCancelled ? "opacity-50 bg-rose-50/20" : ""}>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900 block">
                          #{1000 + Number(ord?.folio || 1)} • {ord?.vehiculos?.marca}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {p.metodo_detalle || p.proveedor_pago}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                        ${Number(p.monto_total).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const targetOrd = ordenes.find((o) => o.id === p.orden_servicio_id);
                              if (targetOrd) {
                                onOpenReceipt(targetOrd, p);
                              }
                            }}
                            className="min-h-[36px] px-2 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 hover:underline inline-flex items-center gap-1 cursor-pointer"
                            title="Ver Recibo Oficial de Pago"
                          >
                            <Receipt size={12} /> Recibo
                          </button>
                          {!isCancelled ? (
                            <button
                              type="button"
                              onClick={() => onRequestCancelPago(p)}
                              className="min-h-[36px] px-2 text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                            >
                              Cancelar
                            </button>
                          ) : (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                              Anulado
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
