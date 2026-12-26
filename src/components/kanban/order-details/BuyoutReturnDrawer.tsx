"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  RotateCcw,
  Loader2,
  Banknote,
  FileText,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  calculateBuyoutReturn,
  type BuyoutReturnResolution,
} from "@/lib/buyoutEngine";
import { ProveedorService } from "@/services/proveedorService";

export interface BuyoutReturnTarget {
  refaccionId: string;
  nombre: string;
  cantidad: number;
  costoUnitario: number;
  precioUnitario: number;
  compraProveedorId?: string | null;
  proveedorId?: string | null;
  proveedorNombre?: string | null;
  fuentePago?: string | null;
  compraMontoCosto?: number;
  compraSaldoPendiente?: number;
}

interface BuyoutReturnDrawerProps {
  open: boolean;
  target: BuyoutReturnTarget | null;
  empresaId: string;
  sucursalId?: string | null;
  ordenServicioId: string;
  ordenFolio?: number;
  usuarioId?: string | null;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
}

export function BuyoutReturnDrawer({
  open,
  target,
  empresaId,
  sucursalId,
  ordenServicioId,
  ordenFolio,
  usuarioId,
  onClose,
  onCompleted,
}: BuyoutReturnDrawerProps) {
  const [cantidadDevuelta, setCantidadDevuelta] = useState<number>(1);
  const [resolucion, setResolucion] = useState<BuyoutReturnResolution>("AJUSTE_CXP");
  const [motivo, setMotivo] = useState<string>("Pieza no compatible / no requerida");
  const [folioNotaCredito, setFolioNotaCredito] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !target) return;
    setCantidadDevuelta(Math.max(1, target.cantidad));
    const isCash =
      target.fuentePago === "CAJA_CHICA" || target.fuentePago === "EFECTIVO";
    setResolucion(isCash ? "REEMBOLSO_EFECTIVO" : "AJUSTE_CXP");
    setMotivo("Pieza no compatible / no requerida");
    setFolioNotaCredito("");
  }, [open, target]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isSubmitting, onClose]);

  const calc = useMemo(() => {
    if (!target) return null;
    return calculateBuyoutReturn({
      cantidadActual: target.cantidad,
      cantidadDevuelta,
      costoUnitario: target.costoUnitario,
      precioUnitario: target.precioUnitario,
      compraMontoCosto: target.compraMontoCosto,
      compraSaldoPendiente: target.compraSaldoPendiente,
      fuentePago: target.fuentePago,
      resolucion,
    });
  }, [target, cantidadDevuelta, resolucion]);

  if (!open || !target || !calc) return null;

  const handleConfirm = async () => {
    if (!calc.isValid) {
      toast.error(calc.validationError || "Cantidad inválida.");
      return;
    }
    if (!motivo.trim()) {
      toast.error("Indica un motivo breve para la devolución.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await ProveedorService.registrarDevolucionBuyout({
        empresaId,
        sucursalId,
        ordenServicioId,
        ordenFolio,
        refaccionId: target.refaccionId,
        nombrePieza: target.nombre,
        cantidadActual: target.cantidad,
        cantidadDevuelta,
        costoUnitario: target.costoUnitario,
        precioUnitario: target.precioUnitario,
        compraProveedorId: target.compraProveedorId,
        proveedorId: target.proveedorId,
        proveedorNombre: target.proveedorNombre,
        resolucion,
        motivo: motivo.trim(),
        folioNotaCredito: folioNotaCredito.trim() || null,
        usuarioId,
      });

      if (!res.success) {
        toast.error(res.error || "No se pudo registrar la devolución.");
        return;
      }

      toast.success(
        res.tipo === "TOTAL"
          ? `Devolución total registrada ($${(res.montoCostoDevuelto || 0).toLocaleString("es-MX")} MXN).`
          : `Devolución parcial registrada (${cantidadDevuelta} pza · $${(res.montoCostoDevuelto || 0).toLocaleString("es-MX")} MXN).`
      );
      await onCompleted();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200 animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Devolución a Refaccionaria
              </h3>
              <p className="text-xs text-slate-500">
                {target.proveedorNombre || "Compra directa"} · {target.cantidad} pza(s) en orden
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Cerrar panel de devolución"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Pieza info */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-sm font-bold text-slate-900">{target.nombre}</p>
            <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-600 font-mono">
              <span>Costo unit: ${target.costoUnitario.toLocaleString("es-MX")}</span>
              <span>Venta unit: ${target.precioUnitario.toLocaleString("es-MX")}</span>
            </div>
          </div>

          {/* Cantidad a devolver */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Cantidad a devolver
              </label>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                {calc.tipo === "TOTAL" ? "Devolución TOTAL" : "Devolución PARCIAL"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCantidadDevuelta((q) => Math.max(1, q - 1))}
                disabled={cantidadDevuelta <= 1 || isSubmitting}
                className="h-12 w-12 rounded-lg border border-slate-300 bg-white text-lg font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 active:scale-95"
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={target.cantidad}
                value={cantidadDevuelta}
                onChange={(e) => setCantidadDevuelta(Math.max(1, Math.min(target.cantidad, Number(e.target.value) || 1)))}
                className="h-12 flex-1 rounded-lg border border-slate-300 text-center font-mono text-lg font-bold text-slate-900"
              />
              <button
                type="button"
                onClick={() => setCantidadDevuelta((q) => Math.min(target.cantidad, q + 1))}
                disabled={cantidadDevuelta >= target.cantidad || isSubmitting}
                className="h-12 w-12 rounded-lg border border-slate-300 bg-white text-lg font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 active:scale-95"
              >
                +
              </button>
              {target.cantidad > 1 && (
                <button
                  type="button"
                  onClick={() => setCantidadDevuelta(target.cantidad)}
                  className="h-12 px-3 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 active:scale-95"
                >
                  Todas
                </button>
              )}
            </div>
          </div>

          {/* Resolución financiera */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
              ¿Cómo responde la refaccionaria?
            </label>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => setResolucion("AJUSTE_CXP")}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left min-h-[56px] transition-all active:scale-[0.99] ${
                  resolucion === "AJUSTE_CXP"
                    ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <CreditCard className="h-5 w-5 text-blue-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Descontar de Cuenta por Pagar (CxP)</p>
                  <p className="text-xs text-slate-500">Reduce tu saldo deudor con este proveedor.</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setResolucion("REEMBOLSO_EFECTIVO")}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left min-h-[56px] transition-all active:scale-[0.99] ${
                  resolucion === "REEMBOLSO_EFECTIVO"
                    ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <Banknote className="h-5 w-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Reembolso en Efectivo a Caja Chica</p>
                  <p className="text-xs text-slate-500">Registra ingreso automático en el turno abierto (Corte Z).</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setResolucion("NOTA_CREDITO")}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left min-h-[56px] transition-all active:scale-[0.99] ${
                  resolucion === "NOTA_CREDITO"
                    ? "border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <FileText className="h-5 w-5 text-indigo-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Nota de Crédito / Saldo a Favor</p>
                  <p className="text-xs text-slate-500">Queda registrado el folio para tu próxima compra.</p>
                </div>
              </button>
            </div>
          </div>

          {resolucion === "NOTA_CREDITO" && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Folio de Nota de Crédito (Opcional)
              </label>
              <input
                type="text"
                value={folioNotaCredito}
                onChange={(e) => setFolioNotaCredito(e.target.value)}
                placeholder="Ej. NC-44821"
                className="h-12 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900"
              />
            </div>
          )}

          {/* Motivo */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Motivo de la devolución
            </label>
            <textarea
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900"
              placeholder="Ej. Medida incorrecta, pieza defectuosa de fábrica..."
            />
          </div>

          {/* Resumen de impacto */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <p className="font-bold text-slate-800 flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 text-blue-600" />
              Impacto automático en el sistema
            </p>
            <div className="flex justify-between text-slate-600">
              <span>Descuento en orden del cliente:</span>
              <span className="font-mono font-bold text-slate-900">
                −${calc.montoVentaDescontado.toLocaleString("es-MX")} MXN
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Costo recuperado de refaccionaria:</span>
              <span className="font-mono font-bold text-emerald-700">
                +${calc.montoCostoDevuelto.toLocaleString("es-MX")} MXN
              </span>
            </div>
            {calc.montoReintegroCaja > 0 && (
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Ingreso extra en Corte Z (Efectivo):</span>
                <span className="font-mono">+${calc.montoReintegroCaja.toLocaleString("es-MX")} MXN</span>
              </div>
            )}
            {calc.deltaReduccionDeudaCxP > 0 && (
              <div className="flex justify-between text-blue-700 font-semibold">
                <span>Reducción deuda CxP proveedor:</span>
                <span className="font-mono">−${calc.deltaReduccionDeudaCxP.toLocaleString("es-MX")} MXN</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-12 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 active:scale-95"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting || !calc.isValid}
            className="h-12 flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50 active:scale-95"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
            Confirmar Devolución
          </button>
        </div>
      </div>
    </div>
  );
}
