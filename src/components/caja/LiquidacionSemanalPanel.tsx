"use client";

import React, { useEffect, useState } from "react";
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Loader2,
  Printer,
  RefreshCw,
  ShieldAlert,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import {
  ComisionesService,
  type EmpleadoLiquidacionResumen,
  type LiquidacionComision,
} from "@/services/comisionesService";
import {
  calculateMechanicSettlement,
  getDefaultWeeklyPeriod,
} from "@/lib/comisionesEngine";

const ADMIN_ROLES = new Set([
  "admin",
  "administrador",
  "owner",
  "dueño",
  "dueno",
  "gerente",
  "superadmin",
  "super_admin",
]);

function escapeHtml(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function LiquidacionSemanalPanel() {
  const { empresa, sucursalActiva, perfil } = useTenant();
  const isAdmin = ADMIN_ROLES.has(String(perfil?.rol || "").trim().toLowerCase());
  const defaultPeriod = getDefaultWeeklyPeriod();

  const [periodoInicio, setPeriodoInicio] = useState(defaultPeriod.inicio);
  const [periodoFin, setPeriodoFin] = useState(defaultPeriod.fin);
  const [pendientes, setPendientes] = useState<EmpleadoLiquidacionResumen[]>([]);
  const [historial, setHistorial] = useState<LiquidacionComision[]>([]);
  const [loading, setLoading] = useState(true);

  // Slide-over Drawer para liquidar a un mecánico
  const [targetEmp, setTargetEmp] = useState<EmpleadoLiquidacionResumen | null>(null);
  const [bonoExtra, setBonoExtra] = useState("0");
  const [metodoPago, setMetodoPago] = useState<"EFECTIVO_CAJA" | "TRANSFERENCIA" | "OTRO">("EFECTIVO_CAJA");
  const [registrarEnCaja, setRegistrarEnCaja] = useState(true);
  const [notas, setNotas] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    if (!empresa?.id) return;
    setLoading(true);
    try {
      const [pendRes, histRes] = await Promise.all([
        ComisionesService.cargarPendientesLiquidacion(
          empresa.id,
          periodoInicio,
          periodoFin
        ),
        ComisionesService.listarHistorialLiquidaciones(empresa.id, 15),
      ]);
      if (pendRes.error) toast.error(pendRes.error);
      setPendientes(pendRes.data);
      setHistorial(histRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [empresa?.id, periodoInicio, periodoFin]);

  const targetCalculoAjustado = targetEmp
    ? calculateMechanicSettlement({
        servicios: targetEmp.calculo.serviciosIncluidos,
        garantias: targetEmp.calculo.garantiasIncluidas,
        bonoExtraMxn: Number(bonoExtra) || 0,
      })
    : null;

  const handleConfirmarLiquidacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresa?.id || !targetEmp || !targetCalculoAjustado) return;

    setSubmitting(true);
    try {
      const res = await ComisionesService.registrarLiquidacion({
        empresaId: empresa.id,
        sucursalId: sucursalActiva?.id || null,
        usuarioId: perfil?.id || null,
        empleadoId: targetEmp.empleadoId,
        empleadoNombre: targetEmp.nombre,
        periodoInicio,
        periodoFin,
        calculo: targetCalculoAjustado,
        metodoPago,
        registrarEnCajaChica: metodoPago === "EFECTIVO_CAJA" && registrarEnCaja,
        notas,
      });

      if (res.error) {
        toast.error(res.error);
        return;
      }

      toast.success(
        `Liquidación registrada para ${targetEmp.nombre}: $${targetCalculoAjustado.totalNetoPagar.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN.`
      );
      setTargetEmp(null);
      setBonoExtra("0");
      setNotas("");
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintRecibo = (liq: LiquidacionComision) => {
    const win = window.open("", "_blank", "width=420,height=650");
    if (!win) return;
    const safeEmpresa = escapeHtml(empresa?.nombre_comercial || "TallerTrack");
    const safeEmpleado = escapeHtml(liq.empleado_nombre);
    const safeMetodo = escapeHtml(liq.metodo_pago);
    const safeNotas = liq.notas ? escapeHtml(liq.notas) : "";
    win.document.write(`
      <html>
        <head>
          <title>Recibo de Comisiones - ${safeEmpleado}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; color: #0f172a; font-size: 13px; }
            h2 { margin: 0 0 4px 0; font-size: 16px; }
            .muted { color: #64748b; font-size: 11px; margin-bottom: 14px; }
            .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #cbd5e1; }
            .total { font-size: 16px; font-weight: bold; margin-top: 10px; border-top: 2px solid #0f172a; padding-top: 8px; }
            .sign { margin-top: 48px; border-top: 1px solid #475569; padding-top: 6px; text-align: center; font-size: 11px; }
          </style>
        </head>
        <body>
          <h2>${safeEmpresa} — Recibo de Comisiones</h2>
          <div class="muted">Periodo: ${escapeHtml(liq.periodo_inicio)} a ${escapeHtml(liq.periodo_fin)} · Pago: ${safeMetodo}</div>
          <div class="row"><span>Técnico / Asesor:</span><strong>${safeEmpleado}</strong></div>
          <div class="row"><span>Mano de Obra Generada:</span><span>$${Number(liq.total_mano_obra).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span></div>
          <div class="row"><span>Comisión Bruta:</span><span>$${Number(liq.total_comision_bruta).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span></div>
          <div class="row"><span>Ajustes por Garantías:</span><span>-$${Number(liq.total_descuentos_garantia).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span></div>
          <div class="row"><span>Bonos Extra:</span><span>+$${Number(liq.total_bonos_extra).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span></div>
          <div class="row total"><span>NETO PAGADO:</span><span>$${Number(liq.total_neto_pagar).toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN</span></div>
          ${safeNotas ? `<p style="font-size:11px;margin-top:12px;">Notas: ${safeNotas}</p>` : ""}
          <div class="sign">Firma de Conformidad — ${safeEmpleado}</div>
        </body>
      </html>
    `);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Liquidación Semanal de Comisiones y Destajo
              </h2>
              <p className="text-xs text-slate-500">
                Calcula comisiones pendientes sin doble pago, aplica descuentos por garantías y descuenta de Corte Z si pagas en efectivo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <input
                type="date"
                value={periodoInicio}
                onChange={(e) => setPeriodoInicio(e.target.value)}
                className="bg-transparent font-mono font-semibold text-slate-800 outline-none"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={periodoFin}
                onChange={(e) => setPeriodoFin(e.target.value)}
                className="bg-transparent font-mono font-semibold text-slate-800 outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Recalcular periodo"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <div className="p-4">
          {loading ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Calculando comisiones pendientes del periodo...
            </div>
          ) : pendientes.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              No hay mecánicos o asesores activos registrados en la empresa.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {pendientes.map((emp) => {
                const c = emp.calculo;
                const hasPending =
                  c.serviciosIncluidos.length > 0 || c.garantiasIncluidas.length > 0;
                return (
                  <div
                    key={emp.empleadoId}
                    className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{emp.nombre}</h3>
                          <p className="text-[11px] text-slate-500">
                            {emp.rol} · {emp.comisionPorcentaje}% destajo
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {c.serviciosIncluidos.length} serv. pend.
                        </span>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-2.5 space-y-1 text-xs font-mono">
                        <div className="flex justify-between text-slate-600">
                          <span className="font-sans">Comisión bruta:</span>
                          <span>${c.totalComisionBruta.toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span>
                        </div>
                        {c.totalDescuentosGarantia > 0 && (
                          <div className="flex justify-between text-rose-700 font-semibold">
                            <span className="font-sans inline-flex items-center gap-1">
                              <ShieldAlert className="h-3 w-3" /> Garantías ({c.garantiasIncluidas.length}):
                            </span>
                            <span>-${c.totalDescuentosGarantia.toLocaleString("es-MX", { minimumFractionDigits: 2 })}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-slate-950 font-bold pt-1 border-t border-slate-200">
                          <span className="font-sans">Neto a liquidar:</span>
                          <span className="text-emerald-700">
                            ${c.totalNetoPagar.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>

                    {c.saldoPendienteArrastre > 0 && (
                      <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Aviso: descuentos por garantías exceden la comisión por ${c.saldoPendienteArrastre.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN.
                      </p>
                    )}

                    {isAdmin ? (
                      <button
                        type="button"
                        disabled={!hasPending}
                        onClick={() => {
                          setTargetEmp(emp);
                          setBonoExtra("0");
                          setMetodoPago("EFECTIVO_CAJA");
                          setRegistrarEnCaja(true);
                          setNotas("");
                        }}
                        className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer active:scale-95 transition-colors"
                      >
                        <Banknote className="h-4 w-4" />
                        {hasPending ? "Liquidar Periodo" : "Sin saldo pendiente ✓"}
                      </button>
                    ) : (
                      <div className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 flex items-center justify-center text-[11px] font-semibold text-slate-500">
                        Solo administradores pueden liquidar nómina
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Historial de Liquidaciones Pagadas */}
      {historial.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Historial de Liquidaciones Pagadas ({historial.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {historial.map((liq) => (
              <div
                key={liq.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">{liq.empleado_nombre}</span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                      {liq.metodo_pago}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {liq.periodo_inicio} → {liq.periodo_fin}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Bruta: ${Number(liq.total_comision_bruta).toLocaleString("es-MX")}
                    {Number(liq.total_descuentos_garantia) > 0
                      ? ` · Garantías: -$${Number(liq.total_descuentos_garantia).toLocaleString("es-MX")}`
                      : ""}
                    {Number(liq.total_bonos_extra) > 0
                      ? ` · Bono: +$${Number(liq.total_bonos_extra).toLocaleString("es-MX")}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-black text-emerald-700">
                    ${Number(liq.total_neto_pagar).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </span>
                  <button
                    type="button"
                    onClick={() => handlePrintRecibo(liq)}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" /> Recibo
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Slide-over Drawer: Confirmar Liquidación */}
      {targetEmp && targetCalculoAjustado && (
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setTargetEmp(null);
          }}
        >
          <form
            onSubmit={handleConfirmarLiquidacion}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Liquidar a {targetEmp.nombre}
                </h3>
                <p className="text-xs text-slate-500">
                  {periodoInicio} a {periodoFin}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetEmp(null)}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Servicios incluidos */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                <p className="font-bold text-slate-700 uppercase text-[10px]">
                  Servicios Incluidos ({targetCalculoAjustado.serviciosIncluidos.length})
                </p>
                {targetCalculoAjustado.serviciosIncluidos.map((s) => (
                  <div key={s.servicioRowId} className="flex justify-between gap-2">
                    <span className="truncate text-slate-700">
                      #{1000 + s.folio} · {s.descripcion}
                    </span>
                    <span className="font-mono font-bold text-emerald-700 shrink-0">
                      +${s.comisionMxn.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>

              {/* Descuentos por garantías */}
              {targetCalculoAjustado.garantiasIncluidas.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-1.5 text-xs">
                  <p className="font-bold text-rose-800 uppercase text-[10px]">
                    Descuentos por Garantías / Retrabajos ({targetCalculoAjustado.garantiasIncluidas.length})
                  </p>
                  {targetCalculoAjustado.garantiasIncluidas.map((g) => (
                    <div key={g.ordenGarantiaId} className="flex justify-between gap-2 text-rose-900">
                      <span className="truncate">
                        #{1000 + g.folio} · {g.motivo}
                      </span>
                      <span className="font-mono font-bold shrink-0">
                        -${g.descuentoMxn.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Bono Adicional / Productividad ($ MXN)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={bonoExtra}
                  onChange={(e) => setBonoExtra(e.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-300 px-3 text-sm font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Método de Pago
                </label>
                <select
                  value={metodoPago}
                  onChange={(e) => setMetodoPago(e.target.value as any)}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="EFECTIVO_CAJA">Efectivo (Caja Chica / Corte Z)</option>
                  <option value="TRANSFERENCIA">Transferencia Bancaria SPEI</option>
                  <option value="OTRO">Otro / Nómina Externa</option>
                </select>
                {metodoPago === "EFECTIVO_CAJA" && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={registrarEnCaja}
                      onChange={(e) => setRegistrarEnCaja(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    Registrar salida automática en Caja Chica (cuadra Corte Z)
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Notas (Opcional)
                </label>
                <input
                  type="text"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. Pago semana 52 completo"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-emerald-900">
                  Neto a Pagar
                </span>
                <span className="font-mono text-xl font-black text-emerald-700">
                  ${targetCalculoAjustado.totalNetoPagar.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex gap-3">
              <button
                type="button"
                onClick={() => setTargetEmp(null)}
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-12 flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-bold text-white disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Confirmar Pago
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
