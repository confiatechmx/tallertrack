"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Droplets,
  KeyRound,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { createClient } from "@/lib/supabase/client";
import {
  InsumosKitsService,
  type InventarioInsumo,
  type ValeAlmacenInsumo,
} from "@/services/insumosKitsService";
import {
  calculateDrumFractions,
  validateWarehousePin,
} from "@/lib/insumosKitsEngine";

const CATEGORIA_LABELS: Record<string, string> = {
  ACEITE_GRANEL: "Aceite a Granel",
  FILTRO: "Filtros",
  REFACCION: "Refacciones",
  CONSUMIBLE: "Consumibles",
  QUIMICO: "Químicos / Fluidos",
};

export function InsumosGranelPanel() {
  const { empresa, sucursalActiva } = useTenant();
  const [insumos, setInsumos] = useState<InventarioInsumo[]>([]);
  const [vales, setVales] = useState<ValeAlmacenInsumo[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNewForm, setShowNewForm] = useState(false);

  // Nuevo insumo form
  const [nombre, setNombre] = useState("");
  const [sku, setSku] = useState("");
  const [categoria, setCategoria] = useState<string>("ACEITE_GRANEL");
  const [unidadMedida, setUnidadMedida] = useState<string>("L");
  const [contenidoEnvase, setContenidoEnvase] = useState("200");
  const [stockActual, setStockActual] = useState("200");
  const [stockMinimo, setStockMinimo] = useState("20");
  const [costoUnitario, setCostoUnitario] = useState("115");
  const [precioVenta, setPrecioVenta] = useState("220");
  const [ubicacion, setUbicacion] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  // Drawer Vale con PIN
  const [valeTarget, setValeTarget] = useState<InventarioInsumo | null>(null);
  const [valeCantidad, setValeCantidad] = useState("4.5");
  const [valePin, setValePin] = useState("");
  const [valeNotas, setValeNotas] = useState("");
  const [valeOrdenId, setValeOrdenId] = useState("");
  const [valeMecanicoId, setValeMecanicoId] = useState("");
  const [valeAgregarAOrden, setValeAgregarAOrden] = useState(true);
  const [ordenesActivas, setOrdenesActivas] = useState<Array<{ id: string; folio: number; estado: string }>>([]);
  const [mecanicosActivos, setMecanicosActivos] = useState<Array<{ id: string; nombre: string }>>([]);
  const [dispatching, setDispatching] = useState(false);

  const loadAll = async () => {
    if (!empresa?.id) return;
    setLoading(true);
    try {
      const supabase = createClient();
      const [insRes, valesRes, ordRes, mecRes] = await Promise.all([
        InsumosKitsService.listarInsumos(empresa.id),
        InsumosKitsService.listarValesRecientes(empresa.id, 12),
        supabase
          .from("ordenes_servicio")
          .select("id, folio, estado")
          .eq("empresa_id", empresa.id)
          .not("estado", "in", '("Entregado","Cancelado")')
          .order("folio", { ascending: false })
          .limit(30),
        supabase
          .from("empleados")
          .select("id, nombre")
          .eq("empresa_id", empresa.id)
          .eq("activo", true)
          .order("nombre", { ascending: true }),
      ]);
      if (insRes.error) toast.error(insRes.error);
      setInsumos(insRes.data);
      setVales(valesRes);
      setOrdenesActivas((ordRes.data || []) as Array<{ id: string; folio: number; estado: string }>);
      setMecanicosActivos((mecRes.data || []) as Array<{ id: string; nombre: string }>);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [empresa?.id]);

  const handleCreateInsumo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresa?.id || !nombre.trim()) return;
    setSavingNew(true);
    try {
      const res = await InsumosKitsService.guardarInsumo({
        empresa_id: empresa.id,
        sucursal_id: sucursalActiva?.id || null,
        sku: sku.trim() || null,
        nombre: nombre.trim(),
        categoria,
        unidad_medida: unidadMedida,
        contenido_envase: Math.max(0.001, Number(contenidoEnvase) || 1),
        stock_actual: Math.max(0, Number(stockActual) || 0),
        stock_minimo: Math.max(0, Number(stockMinimo) || 0),
        costo_unitario: Math.max(0, Number(costoUnitario) || 0),
        precio_venta: Math.max(0, Number(precioVenta) || 0),
        ubicacion: ubicacion.trim() || null,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Insumo "${nombre.trim()}" guardado en almacén.`);
      setNombre("");
      setSku("");
      setUbicacion("");
      setShowNewForm(false);
      await loadAll();
    } finally {
      setSavingNew(false);
    }
  };

  const handleRestock = async (item: InventarioInsumo) => {
    if (!empresa?.id) return;
    const addQty = Number(item.contenido_envase || 1);
    const res = await InsumosKitsService.reabastecerInsumo(
      empresa.id,
      item.id,
      addQty,
      Number(item.stock_actual || 0)
    );
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`+${addQty} ${item.unidad_medida} agregados a ${item.nombre}.`);
    await loadAll();
  };

  const handleDispatchVale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valeTarget) return;
    const qty = Number(valeCantidad) || 0;
    if (qty <= 0) {
      toast.error("Indica una cantidad mayor a 0.");
      return;
    }
    if (!validateWarehousePin(valePin)) {
      toast.error("Ingresa un PIN numérico de 4 a 6 dígitos para autorizar el vale.");
      return;
    }

    setDispatching(true);
    try {
      const res = await InsumosKitsService.despacharValeConPin({
        insumoId: valeTarget.id,
        cantidad: qty,
        ordenServicioId: valeOrdenId || null,
        mecanicoId: valeMecanicoId || null,
        pinVerificado: true,
        notas: valeNotas.trim() || "Salida por vale de almacén",
        agregarAOrden: Boolean(valeOrdenId && valeAgregarAOrden),
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo despachar el vale.");
        return;
      }
      toast.success(
        `Vale autorizado (PIN ✓): -${qty} ${valeTarget.unidad_medida} de ${valeTarget.nombre}. Restan ${res.nuevoStock} ${valeTarget.unidad_medida}.`
      );
      setValeTarget(null);
      setValePin("");
      setValeNotas("");
      setValeOrdenId("");
      setValeMecanicoId("");
      await loadAll();
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Almacén de Refacciones e Insumos a Granel ({insumos.length})
              </h2>
              <p className="text-xs text-slate-500">
                Control fraccionado de tambos de aceite (200L → litros), filtros, consumibles y vales de salida con PIN
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Recargar insumos"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 text-xs sm:text-sm font-bold text-white cursor-pointer active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Nuevo Insumo / Tambo
            </button>
          </div>
        </div>

        {showNewForm && (
          <form
            onSubmit={handleCreateInsumo}
            className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Nombre del Insumo / Refacción *
                </label>
                <input
                  type="text"
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. Aceite Sintético 5W-30 (Tambo 200L)"
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Categoría
                </label>
                <select
                  value={categoria}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCategoria(next);
                    if (next === "ACEITE_GRANEL") {
                      setUnidadMedida("L");
                      setContenidoEnvase("200");
                      setStockActual("200");
                    } else if (next === "FILTRO" || next === "REFACCION") {
                      setUnidadMedida("PZA");
                      setContenidoEnvase("1");
                      setStockActual("10");
                    }
                  }}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                >
                  {Object.entries(CATEGORIA_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Unidad de Despacho
                </label>
                <select
                  value={unidadMedida}
                  onChange={(e) => setUnidadMedida(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="L">Litros (L)</option>
                  <option value="ML">Mililitros (ML)</option>
                  <option value="PZA">Pieza (PZA)</option>
                  <option value="JGO">Juego (JGO)</option>
                  <option value="KG">Kilogramo (KG)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Contenido Envase
                </label>
                <input
                  type="number"
                  step="any"
                  value={contenidoEnvase}
                  onChange={(e) => setContenidoEnvase(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Stock Inicial
                </label>
                <input
                  type="number"
                  step="any"
                  value={stockActual}
                  onChange={(e) => setStockActual(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Stock Mínimo
                </label>
                <input
                  type="number"
                  step="any"
                  value={stockMinimo}
                  onChange={(e) => setStockMinimo(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Costo / {unidadMedida} ($)
                </label>
                <input
                  type="number"
                  step="any"
                  value={costoUnitario}
                  onChange={(e) => setCostoUnitario(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Venta / {unidadMedida} ($)
                </label>
                <input
                  type="number"
                  step="any"
                  value={precioVenta}
                  onChange={(e) => setPrecioVenta(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  SKU / Ubicación
                </label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="RACK-A1"
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingNew}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white disabled:opacity-50"
              >
                {savingNew ? <Loader2 className="h-4 w-4 animate-spin" /> : <Package className="h-4 w-4" />}
                Guardar Insumo
              </button>
            </div>
          </form>
        )}

        {/* Lista de Insumos */}
        <div className="p-4 sm:p-5">
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">Cargando almacén...</div>
          ) : insumos.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                Aún no tienes insumos a granel ni refacciones internas registradas.
              </p>
              <p className="text-xs text-slate-500">
                Registra tu primer tambo de aceite 200L, filtros o consumibles para despachar con vale PIN y usarlos en Kits de Servicio.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {insumos.map((item) => {
                const frac = calculateDrumFractions(
                  Number(item.stock_actual),
                  Number(item.stock_minimo),
                  Number(item.contenido_envase),
                  item.unidad_medida
                );
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      frac.isLowStock
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {CATEGORIA_LABELS[item.categoria] || item.categoria}
                            {item.sku ? ` · ${item.sku}` : ""}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 leading-snug">
                            {item.nombre}
                          </h3>
                        </div>
                        {frac.isLowStock && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                            <AlertTriangle className="h-3 w-3" /> Stock bajo
                          </span>
                        )}
                      </div>

                      {/* Medidor visual de envase / tambo */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-mono">
                          <span className="font-bold text-slate-900">
                            {frac.stockActual} {item.unidad_medida}
                          </span>
                          <span className="text-slate-500">
                            {frac.isBulk
                              ? `${frac.envasesEquivalentes} envase(s) de ${frac.contenidoEnvase} ${item.unidad_medida}`
                              : `Mín: ${item.stock_minimo} ${item.unidad_medida}`}
                          </span>
                        </div>
                        {frac.isBulk && (
                          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                frac.isLowStock ? "bg-amber-500" : "bg-emerald-500"
                              }`}
                              style={{ width: `${frac.porcentajeEnvaseActual}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1">
                        <span>
                          Costo: <strong className="font-mono">${Number(item.costo_unitario).toLocaleString("es-MX")}</strong>/{item.unidad_medida}
                        </span>
                        <span>
                          Venta: <strong className="font-mono text-emerald-700">${Number(item.precio_venta).toLocaleString("es-MX")}</strong>/{item.unidad_medida}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setValeTarget(item);
                          setValeCantidad(item.unidad_medida === "L" ? "4.5" : "1");
                          setValePin("");
                          setValeNotas("");
                        }}
                        className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer active:scale-95"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Vale con PIN
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRestock(item)}
                        className="min-h-[44px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer active:scale-95"
                        title={`Sumar 1 envase (+${item.contenido_envase} ${item.unidad_medida})`}
                      >
                        +{item.contenido_envase} {item.unidad_medida}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Últimos vales emitidos */}
      {vales.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-3">
            Últimos Vales de Almacén Despachados ({vales.length})
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {vales.slice(0, 6).map((v) => {
              const ins = insumos.find((i) => i.id === v.insumo_id);
              return (
                <div key={v.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900">
                      {ins?.nombre || "Insumo"}
                    </span>
                    <span className="text-slate-500 ml-2">
                      {v.notas || "Salida de almacén"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono">
                    <span className="font-bold text-rose-700">
                      -{v.cantidad} {ins?.unidad_medida || ""}
                    </span>
                    {v.pin_verificado && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-sans font-bold text-emerald-700 border border-emerald-200">
                        PIN ✓
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Slide-over Drawer: Emitir Vale de Almacén con PIN */}
      {valeTarget && (
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !dispatching) setValeTarget(null);
          }}
        >
          <form
            onSubmit={handleDispatchVale}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Vale de Almacén con PIN
                  </h3>
                  <p className="text-xs text-slate-500">{valeTarget.nombre}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setValeTarget(null)}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between">
                <span className="text-slate-600">Disponible en almacén:</span>
                <span className="font-mono font-bold text-slate-900">
                  {valeTarget.stock_actual} {valeTarget.unidad_medida}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Cantidad a despachar ({valeTarget.unidad_medida}) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max={Number(valeTarget.stock_actual)}
                  required
                  value={valeCantidad}
                  onChange={(e) => setValeCantidad(e.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  PIN del Técnico / Almacenista (4–6 dígitos) *
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={valePin}
                  onChange={(e) => setValePin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••"
                  className="h-12 w-full rounded-xl border border-slate-300 px-3 text-center text-lg font-mono tracking-[0.4em]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Vincular a Orden Activa (Opcional)
                </label>
                <select
                  value={valeOrdenId}
                  onChange={(e) => setValeOrdenId(e.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium"
                >
                  <option value="">Sin vincular a orden (consumo general)</option>
                  {ordenesActivas.map((o) => (
                    <option key={o.id} value={o.id}>
                      Orden #{1000 + Number(o.folio || 0)} · {o.estado}
                    </option>
                  ))}
                </select>
                {valeOrdenId && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={valeAgregarAOrden}
                      onChange={(e) => setValeAgregarAOrden(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    Cargar automáticamente como partida cobrable en la orden
                  </label>
                )}
              </div>

              {mecanicosActivos.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Mecánico / Responsable (Opcional)
                  </label>
                  <select
                    value={valeMecanicoId}
                    onChange={(e) => setValeMecanicoId(e.target.value)}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium"
                  >
                    <option value="">Seleccionar mecánico...</option>
                    {mecanicosActivos.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Notas / Referencia (Opcional)
                </label>
                <input
                  type="text"
                  value={valeNotas}
                  onChange={(e) => setValeNotas(e.target.value)}
                  placeholder="Ej. Afinación Jetta Placas ABC-123"
                  className="h-12 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex gap-3">
              <button
                type="button"
                onClick={() => setValeTarget(null)}
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={dispatching}
                className="h-12 flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-bold text-white disabled:opacity-50"
              >
                {dispatching ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                Autorizar Salida
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
