"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Loader2,
  ShoppingBag,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";
import { ConcurrencyService } from "@/services/concurrencyService";
import { auditLogService } from "@/services/auditLogService";
import {
  computeTireOuterDiameterMm,
  findEquivalentTires,
  matchesNormalizedTireQuery,
  parseDotAgeMonths,
  type TireMeasureLike,
} from "@/lib/llanteroPro";

interface LlanteroProToolsProps<T extends TireMeasureLike> {
  inventory: T[];
  onRefresh: () => Promise<void>;
}

type ToolTab = "EQUIVALENCIAS" | "WALKIN" | "CONTEO_CIEGO";

export function LlanteroProTools<T extends TireMeasureLike>({
  inventory,
  onRefresh,
}: LlanteroProToolsProps<T>) {
  const { empresa, sucursalActiva, perfil } = useTenant();
  const [tool, setTool] = useState<ToolTab>("EQUIVALENCIAS");

  // 1. Calculadora de Equivalencias (±3%)
  const [eqAncho, setEqAncho] = useState(205);
  const [eqPerfil, setEqPerfil] = useState(55);
  const [eqRin, setEqRin] = useState(16);

  const targetDiameterMm = useMemo(
    () => computeTireOuterDiameterMm(eqAncho, eqPerfil, eqRin),
    [eqAncho, eqPerfil, eqRin]
  );

  const equivalenceMatches = useMemo(
    () => findEquivalentTires({ ancho: eqAncho, perfil: eqPerfil, rin: eqRin }, inventory, 3.0),
    [eqAncho, eqPerfil, eqRin, inventory]
  );

  // 2. Venta Rápida Mostrador (Walk-in)
  const [walkQuery, setWalkQuery] = useState("");
  const [selectedTireId, setSelectedTireId] = useState<string>("");
  const [walkQty, setWalkQty] = useState<number>(2);
  const [walkMethod, setWalkMethod] = useState<"Efectivo" | "Tarjeta TPV" | "Transferencia SPEI">("Efectivo");
  const [walkSubmitting, setWalkSubmitting] = useState(false);

  const walkFiltered = useMemo(
    () => inventory.filter((t) => t.stock_actual > 0 && matchesNormalizedTireQuery(t, walkQuery)).slice(0, 12),
    [inventory, walkQuery]
  );
  const selectedWalkTire = useMemo(
    () => inventory.find((t) => t.id === selectedTireId) || walkFiltered[0] || null,
    [inventory, selectedTireId, walkFiltered]
  );

  const handleWalkInSale = async () => {
    if (!selectedWalkTire) {
      toast.error("Selecciona una llanta con existencia.");
      return;
    }
    if (walkQty <= 0 || walkQty > selectedWalkTire.stock_actual) {
      toast.error(`Stock insuficiente (disponible: ${selectedWalkTire.stock_actual}).`);
      return;
    }
    setWalkSubmitting(true);
    try {
      const supabase = createClient();

      // 1. Verificar turno de Caja abierto para que la venta sume al Corte Z
      let turnoQuery = supabase
        .from("caja_turnos")
        .select("id, sucursal_id")
        .eq("estado", "ABIERTO")
        .order("fecha_apertura", { ascending: false })
        .limit(1);
      if (sucursalActiva?.id) {
        turnoQuery = turnoQuery.eq("sucursal_id", sucursalActiva.id);
      }
      const { data: turnosAbiertos } = await turnoQuery;
      const turnoActivo = turnosAbiertos?.[0];

      if (!turnoActivo) {
        toast.error(
          "Abre primero un turno en Caja para que esta venta rápida se refleje correctamente en el Corte Z."
        );
        return;
      }

      // 2. Descontar stock de forma atómica
      const res = await ConcurrencyService.ajustarStock({
        llantaId: selectedWalkTire.id,
        delta: -walkQty,
        permitirNegativo: false,
      });
      if (!res.success) {
        toast.error(res.message || "No se pudo descontar el inventario.");
        return;
      }

      // 3. Registrar ingreso en caja_movimientos ligado al turno activo (entra directo al Corte Z)
      const total = walkQty * Number(selectedWalkTire.precio_venta || 0);
      const concepto = `Venta mostrador (Walk-in): ${walkQty}x ${selectedWalkTire.marca} ${selectedWalkTire.ancho}/${selectedWalkTire.perfil} R${selectedWalkTire.rin}`;

      const { error: movErr } = await supabase.from("caja_movimientos").insert({
        empresa_id: empresa?.id,
        sucursal_id: turnoActivo.sucursal_id || sucursalActiva?.id || null,
        caja_turno_id: turnoActivo.id,
        tipo: "Ingreso Extra",
        categoria: "Venta Mostrador Llantas",
        concepto,
        metodo: walkMethod,
        monto: total,
        responsable: perfil?.nombre || "Mostrador",
        usuario_id: perfil?.id || null,
      });

      if (movErr) {
        // Revertir stock si falló el registro contable en caja
        await ConcurrencyService.ajustarStock({
          llantaId: selectedWalkTire.id,
          delta: walkQty,
          permitirNegativo: true,
        });
        toast.error(`No se pudo registrar en Caja (stock revertido): ${movErr.message}`);
        return;
      }

      toast.success(
        `Venta registrada en Caja y Corte Z: ${walkQty}x ${selectedWalkTire.marca} · $${total.toLocaleString("es-MX")} MXN (${walkMethod})`
      );
      await onRefresh();
    } finally {
      setWalkSubmitting(false);
    }
  };

  // 3. Conteo Físico Ciego & Kardex de Mermas
  const [blindCounts, setBlindCounts] = useState<Record<string, string>>({});
  const [blindReason, setBlindReason] = useState<"Conteo físico ciego" | "Merma / Daño" | "Ajuste de almacén">("Conteo físico ciego");
  const [revealSystemStock, setRevealSystemStock] = useState(false);
  const [applyingBlind, setApplyingBlind] = useState(false);

  const blindDiffs = useMemo(() => {
    return inventory
      .filter((t) => blindCounts[t.id] !== undefined && blindCounts[t.id] !== "")
      .map((t) => {
        const physical = Math.max(0, Number(blindCounts[t.id]) || 0);
        const delta = physical - t.stock_actual;
        return { tire: t, physical, delta };
      });
  }, [inventory, blindCounts]);

  const handleApplyBlindCount = async () => {
    const toAdjust = blindDiffs.filter((d) => d.delta !== 0);
    if (toAdjust.length === 0) {
      toast.info("No hay diferencias que aplicar.");
      return;
    }
    setApplyingBlind(true);
    try {
      const supabase = createClient();
      let applied = 0;
      for (const item of toAdjust) {
        const res = await ConcurrencyService.ajustarStock({
          llantaId: item.tire.id,
          delta: item.delta,
          permitirNegativo: false,
        });
        if (res.success) {
          applied++;
          if (empresa?.id) {
            await auditLogService.logCustomEvent({
              entityType: "inventario_llantas",
              entityId: item.tire.id,
              action: "UPDATE",
              severity: Math.abs(item.delta) >= 4 ? "WARNING" : "INFO",
              summary: `Conteo ciego (${blindReason}): ${item.tire.marca || ""} ${item.tire.ancho}/${item.tire.perfil}R${item.tire.rin} (${item.tire.stock_actual} → ${item.physical})`,
              motivo: blindReason,
              details: {
                stock_anterior: item.tire.stock_actual,
                stock_fisico: item.physical,
                delta: item.delta,
              },
            });
          }
        }
      }
      toast.success(
        `Conteo auditado (${blindReason}): ${applied} SKU(s) ajustados en inventario.`
      );
      setBlindCounts({});
      setRevealSystemStock(false);
      await onRefresh();
    } finally {
      setApplyingBlind(false);
    }
  };

  // Conteo de alertas DOT >36m
  const dotOldCount = useMemo(
    () =>
      inventory.filter((t) => {
        const d = parseDotAgeMonths(t.dot_anio);
        return d.alert === "OLD_36M" || d.alert === "EXPIRED_60M";
      }).length,
    [inventory]
  );

  return (
    <div className="space-y-5">
      {/* Navegación interna Herramientas Pro */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1.5 bg-slate-200/70 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setTool("EQUIVALENCIAS")}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
              tool === "EQUIVALENCIAS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Calculator className="w-4 h-4 text-[#1C3EFF]" />
            Equivalencias (±3%)
          </button>
          <button
            type="button"
            onClick={() => setTool("WALKIN")}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
              tool === "WALKIN" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-emerald-600" />
            Venta Rápida Mostrador
          </button>
          <button
            type="button"
            onClick={() => setTool("CONTEO_CIEGO")}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
              tool === "CONTEO_CIEGO" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ClipboardCheck className="w-4 h-4 text-amber-600" />
            Conteo Físico Ciego & Mermas
          </button>
        </div>

        {dotOldCount > 0 && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            {dotOldCount} SKU(s) con DOT &gt; 36 meses en bodega
          </div>
        )}
      </div>

      {/* 1. CALCULADORA DE EQUIVALENCIAS (±3%) */}
      {tool === "EQUIVALENCIAS" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Calculadora de Equivalencias (±3% Diámetro Exterior)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Si no tienes la medida exacta en rack, ofrece una alternativa segura sin afectar velocímetro ni suspensión.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Ancho</label>
                <input
                  type="number"
                  value={eqAncho}
                  onChange={(e) => setEqAncho(Number(e.target.value) || 0)}
                  className="w-20 min-h-[44px] rounded-xl border border-slate-200 px-2.5 text-sm font-mono font-bold text-center"
                />
              </div>
              <span className="text-slate-400 font-bold pt-4">/</span>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Perfil</label>
                <input
                  type="number"
                  value={eqPerfil}
                  onChange={(e) => setEqPerfil(Number(e.target.value) || 0)}
                  className="w-20 min-h-[44px] rounded-xl border border-slate-200 px-2.5 text-sm font-mono font-bold text-center"
                />
              </div>
              <span className="text-slate-400 font-bold pt-4">R</span>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Rin</label>
                <input
                  type="number"
                  value={eqRin}
                  onChange={(e) => setEqRin(Number(e.target.value) || 0)}
                  className="w-20 min-h-[44px] rounded-xl border border-slate-200 px-2.5 text-sm font-mono font-bold text-center"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-2.5">
            <span className="text-slate-600">
              Diámetro OEM referencia (<strong className="font-mono">{eqAncho}/{eqPerfil} R{eqRin}</strong>):
            </span>
            <span className="font-mono font-extrabold text-slate-900">{targetDiameterMm} mm</span>
          </div>

          {equivalenceMatches.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              No se encontraron llantas equivalentes dentro de ±3% en tu inventario actual.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                    <th className="py-2 pr-3">Medida</th>
                    <th className="py-2 pr-3">Marca / Modelo</th>
                    <th className="py-2 pr-3">Rack / DOT</th>
                    <th className="py-2 pr-3 text-right">Diámetro</th>
                    <th className="py-2 pr-3 text-right">Variación</th>
                    <th className="py-2 pr-3 text-center">Stock</th>
                    <th className="py-2 text-right">Precio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {equivalenceMatches.map((m) => {
                    const dot = parseDotAgeMonths(m.tire.dot_anio);
                    return (
                      <tr key={m.tire.id}>
                        <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">
                          {m.tire.ancho}/{m.tire.perfil} R{m.tire.rin}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-bold text-slate-900">{m.tire.marca}</span>{" "}
                          <span className="text-slate-500">{m.tire.modelo_llanta}</span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                          {m.tire.ubicacion_rack || "—"} · {m.tire.dot_anio || "N/D"}
                          {(dot.alert === "OLD_36M" || dot.alert === "EXPIRED_60M") && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                              {dot.monthsOld}m
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{m.diameterMm} mm</td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold">
                          <span className={Math.abs(m.diffPct) <= 1.5 ? "text-emerald-700" : "text-amber-700"}>
                            {m.diffPct > 0 ? `+${m.diffPct}%` : `${m.diffPct}%`}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-center font-mono font-bold text-slate-900">
                          {m.tire.stock_actual}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold text-slate-900">
                          ${Number(m.tire.precio_venta || 0).toLocaleString("es-MX")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. VENTA RÁPIDA MOSTRADOR (WALK-IN) */}
      {tool === "WALKIN" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Venta Rápida Mostrador (Sin Orden de Vehículo)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Para clientes que solo pasan a llevarse llantas. Busca con medida normalizada (ej. <span className="font-mono">2055516</span>) y descuenta stock al instante.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7 space-y-3">
              <input
                type="text"
                value={walkQuery}
                onChange={(e) => setWalkQuery(e.target.value)}
                placeholder="Buscar por medida (ej. 2055516), marca o rack..."
                className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {walkFiltered.map((t) => {
                  const isSel = selectedWalkTire?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTireId(t.id)}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between text-left text-xs cursor-pointer transition-colors ${
                        isSel ? "bg-blue-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <div>
                        <span className="font-mono font-bold text-slate-900">
                          {t.ancho}/{t.perfil} R{t.rin}
                        </span>{" "}
                        <span className="font-semibold text-slate-700">{t.marca}</span>{" "}
                        <span className="text-slate-500">{t.modelo_llanta}</span>
                      </div>
                      <div className="text-right font-mono">
                        <span className="font-bold text-slate-900">
                          ${Number(t.precio_venta).toLocaleString("es-MX")}
                        </span>
                        <span className="ml-2 text-[11px] text-slate-500">({t.stock_actual} disp.)</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-5 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-900 uppercase tracking-wider">Resumen de Mostrador</p>
                {selectedWalkTire ? (
                  <>
                    <div className="text-xs text-slate-700">
                      <p className="font-bold text-slate-900">
                        {selectedWalkTire.marca} {selectedWalkTire.modelo_llanta}
                      </p>
                      <p className="font-mono text-slate-500">
                        {selectedWalkTire.ancho}/{selectedWalkTire.perfil} R{selectedWalkTire.rin} · Stock:{" "}
                        {selectedWalkTire.stock_actual}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cantidad</label>
                        <input
                          type="number"
                          min={1}
                          max={selectedWalkTire.stock_actual}
                          value={walkQty}
                          onChange={(e) => setWalkQty(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Método</label>
                        <select
                          value={walkMethod}
                          onChange={(e) => setWalkMethod(e.target.value as typeof walkMethod)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                        >
                          <option value="Efectivo">Efectivo</option>
                          <option value="Tarjeta TPV">Tarjeta TPV</option>
                          <option value="Transferencia SPEI">Transferencia SPEI</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm">
                      <span className="font-bold text-slate-700">Total a cobrar</span>
                      <span className="font-mono text-lg font-extrabold text-[#1C3EFF]">
                        ${(walkQty * Number(selectedWalkTire.precio_venta || 0)).toLocaleString("es-MX")} MXN
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Selecciona una llanta de la lista.</p>
                )}
              </div>

              <button
                type="button"
                disabled={!selectedWalkTire || walkSubmitting}
                onClick={handleWalkInSale}
                className="w-full min-h-[48px] rounded-xl bg-[#1C3EFF] hover:bg-[#1532D4] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {walkSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Descontar Stock y Registrar Venta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. CONTEO FÍSICO CIEGO & MERMAS */}
      {tool === "CONTEO_CIEGO" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Conteo Físico Ciego & Kardex de Mermas
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Captura las piezas reales en rack sin ver el stock teórico para auditar mermas o sobrantes con precisión.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={blindReason}
                onChange={(e) => setBlindReason(e.target.value as typeof blindReason)}
                className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold bg-white"
              >
                <option value="Conteo físico ciego">Conteo físico ciego</option>
                <option value="Merma / Daño">Merma / Daño</option>
                <option value="Ajuste de almacén">Ajuste de almacén</option>
              </select>
              <button
                type="button"
                onClick={() => setRevealSystemStock((v) => !v)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {revealSystemStock ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {revealSystemStock ? "Ocultar teórico" : "Revelar diferencias"}
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 sticky top-0">
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 px-3">Medida / Marca</th>
                  <th className="py-2 px-3">Rack</th>
                  <th className="py-2 px-3 text-center">Conteo Físico</th>
                  {revealSystemStock && <th className="py-2 px-3 text-center">Sistema</th>}
                  {revealSystemStock && <th className="py-2 px-3 text-right">Diferencia</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventory.slice(0, 40).map((t) => {
                  const val = blindCounts[t.id] ?? "";
                  const hasVal = val !== "";
                  const diff = hasVal ? (Number(val) || 0) - t.stock_actual : 0;
                  return (
                    <tr key={t.id}>
                      <td className="py-2 px-3">
                        <span className="font-mono font-bold text-slate-900">
                          {t.ancho}/{t.perfil} R{t.rin}
                        </span>{" "}
                        <span className="text-slate-600">{t.marca} {t.modelo_llanta}</span>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500">{t.ubicacion_rack || "—"}</td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="number"
                          min={0}
                          value={val}
                          onChange={(e) =>
                            setBlindCounts((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          placeholder="—"
                          className="w-20 min-h-[36px] rounded-lg border border-slate-200 px-2 text-center font-mono font-bold"
                        />
                      </td>
                      {revealSystemStock && (
                        <td className="py-2 px-3 text-center font-mono text-slate-600">
                          {t.stock_actual}
                        </td>
                      )}
                      {revealSystemStock && (
                        <td className="py-2 px-3 text-right font-mono font-bold">
                          {!hasVal ? (
                            <span className="text-slate-400">—</span>
                          ) : diff === 0 ? (
                            <span className="text-emerald-600">OK (0)</span>
                          ) : (
                            <span className={diff < 0 ? "text-rose-600" : "text-sky-700"}>
                              {diff > 0 ? `+${diff}` : diff}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              SKUs contados: <strong className="font-mono text-slate-900">{blindDiffs.length}</strong>
            </span>
            <button
              type="button"
              disabled={applyingBlind || blindDiffs.length === 0}
              onClick={handleApplyBlindCount}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {applyingBlind && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Aplicar Ajustes de Conteo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
