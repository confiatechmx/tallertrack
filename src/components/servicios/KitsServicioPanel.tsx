"use client";

import React, { useEffect, useState } from "react";
import {
  Layers,
  Loader2,
  Plus,
  Trash2,
  Wrench,
  Package,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { createClient } from "@/lib/supabase/client";
import {
  InsumosKitsService,
  type InventarioInsumo,
  type KitConItems,
} from "@/services/insumosKitsService";
import { calculateKitTotals } from "@/lib/insumosKitsEngine";

interface DraftKitItem {
  tipo: "SERVICIO" | "INSUMO" | "REFACCION_LIBRE";
  servicio_id?: string | null;
  insumo_id?: string | null;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number;
}

interface CatalogServiceOption {
  id: string;
  nombre: string;
  precio_base: number;
}

export function KitsServicioPanel() {
  const { empresa } = useTenant();
  const [kits, setKits] = useState<KitConItems[]>([]);
  const [insumos, setInsumos] = useState<InventarioInsumo[]>([]);
  const [catalogoServicios, setCatalogoServicios] = useState<CatalogServiceOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);

  // Builder form state
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState("Mantenimiento");
  const [horas, setHoras] = useState("1.5");
  const [precioSugerido, setPrecioSugerido] = useState("");
  const [draftItems, setDraftItems] = useState<DraftKitItem[]>([
    {
      tipo: "SERVICIO",
      descripcion: "Mano de Obra Afinación",
      cantidad: 1,
      precio_unitario: 650,
      costo_unitario: 0,
    },
  ]);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    if (!empresa?.id) return;
    setLoading(true);
    try {
      const supabase = createClient();
      const [kitsRes, insRes, srvRes] = await Promise.all([
        InsumosKitsService.listarKits(empresa.id),
        InsumosKitsService.listarInsumos(empresa.id),
        supabase
          .from("servicios_taller")
          .select("id, nombre, precio_base")
          .eq("empresa_id", empresa.id)
          .eq("activo", true)
          .order("nombre", { ascending: true }),
      ]);
      setKits(kitsRes.data);
      setInsumos(insRes.data);
      setCatalogoServicios((srvRes.data || []) as CatalogServiceOption[]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [empresa?.id]);

  const previewTotals = calculateKitTotals(
    draftItems,
    precioSugerido ? Number(precioSugerido) : null
  );

  const handleAddDraftRow = (tipo: "SERVICIO" | "INSUMO" | "REFACCION_LIBRE") => {
    const firstInsumo = insumos[0];
    if (tipo === "INSUMO" && firstInsumo) {
      setDraftItems((prev) => [
        ...prev,
        {
          tipo: "INSUMO",
          insumo_id: firstInsumo.id,
          descripcion: `${firstInsumo.nombre} (${firstInsumo.unidad_medida})`,
          cantidad: firstInsumo.unidad_medida === "L" ? 4.5 : 1,
          precio_unitario: Number(firstInsumo.precio_venta || 0),
          costo_unitario: Number(firstInsumo.costo_unitario || 0),
        },
      ]);
      return;
    }

    const firstSrv = catalogoServicios[0];
    if (tipo === "SERVICIO" && firstSrv) {
      setDraftItems((prev) => [
        ...prev,
        {
          tipo: "SERVICIO",
          servicio_id: firstSrv.id,
          descripcion: firstSrv.nombre,
          cantidad: 1,
          precio_unitario: Number(firstSrv.precio_base || 0),
          costo_unitario: 0,
        },
      ]);
      return;
    }

    setDraftItems((prev) => [
      ...prev,
      {
        tipo,
        descripcion: tipo === "SERVICIO" ? "Servicio adicional" : "Filtro / Refacción",
        cantidad: 1,
        precio_unitario: tipo === "SERVICIO" ? 350 : 180,
        costo_unitario: tipo === "SERVICIO" ? 0 : 95,
      },
    ]);
  };

  const handleCreateKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresa?.id || !nombre.trim() || draftItems.length === 0) return;

    setSaving(true);
    try {
      const res = await InsumosKitsService.crearKit({
        empresaId: empresa.id,
        nombre: nombre.trim(),
        categoria,
        tiempoEstimadoHoras: Number(horas) || 1,
        precioPaqueteSugerido: precioSugerido ? Number(precioSugerido) : null,
        items: draftItems.filter((i) => i.descripcion.trim().length > 0),
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Kit "${nombre.trim()}" guardado. Ya puedes aplicarlo en 1 clic en cualquier orden.`);
      setNombre("");
      setPrecioSugerido("");
      setShowBuilder(false);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKit = async (kit: KitConItems) => {
    if (!empresa?.id) return;
    const res = await InsumosKitsService.eliminarKit(empresa.id, kit.id);
    if (!res.success) {
      toast.error(res.error || "No se pudo eliminar el kit.");
      return;
    }
    toast.success(`Kit "${kit.nombre}" eliminado.`);
    await loadData();
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Kits de Servicio / Canned Jobs ({kits.length})
            </h2>
            <p className="text-xs text-slate-500">
              Paquetes compuestos (mano de obra + aceite a granel + filtros) que se cargan en 1 clic en cualquier orden
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowBuilder((v) => !v)}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 text-xs sm:text-sm font-bold text-white cursor-pointer active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Nuevo Kit de Servicio
        </button>
      </div>

      {showBuilder && (
        <form
          onSubmit={handleCreateKit}
          className="p-4 sm:p-5 bg-indigo-50/40 border-b border-slate-200 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Nombre del Paquete / Kit *
              </label>
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Afinación Mayor 4 Cilindros (Sintético)"
                className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Categoría
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="Mantenimiento">Mantenimiento</option>
                <option value="Frenos">Frenos</option>
                <option value="Suspensión">Suspensión</option>
                <option value="Diagnóstico">Diagnóstico</option>
                <option value="Llantas">Llantas</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Tiempo Est. (hrs)
              </label>
              <input
                type="number"
                step="0.25"
                value={horas}
                onChange={(e) => setHoras(e.target.value)}
                className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-indigo-700 mb-1">
                Precio Paquete ($)
              </label>
              <input
                type="number"
                step="any"
                value={precioSugerido}
                onChange={(e) => setPrecioSugerido(e.target.value)}
                placeholder="Auto (suma)"
                className="h-11 w-full rounded-lg border border-indigo-300 bg-white px-2.5 text-xs font-mono font-bold"
                title="Opcional: fija un precio cerrado de paquete (se prorratea entre las partidas)"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Partidas del Kit ({draftItems.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddDraftRow("SERVICIO")}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Wrench className="h-3 w-3" /> + Mano de Obra
                </button>
                <button
                  type="button"
                  onClick={() => handleAddDraftRow("INSUMO")}
                  className="min-h-[36px] px-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-bold text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Package className="h-3 w-3" /> + Insumo Almacén
                </button>
                <button
                  type="button"
                  onClick={() => handleAddDraftRow("REFACCION_LIBRE")}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  + Refacción Libre
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {draftItems.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 items-center"
                >
                  <div className="sm:col-span-5 space-y-1">
                    {row.tipo === "INSUMO" && insumos.length > 0 ? (
                      <select
                        value={row.insumo_id || ""}
                        onChange={(e) => {
                          const found = insumos.find((i) => i.id === e.target.value);
                          setDraftItems((prev) =>
                            prev.map((r, i) =>
                              i === idx && found
                                ? {
                                    ...r,
                                    insumo_id: found.id,
                                    descripcion: `${found.nombre} (${found.unidad_medida})`,
                                    precio_unitario: Number(found.precio_venta || 0),
                                    costo_unitario: Number(found.costo_unitario || 0),
                                  }
                                : r
                            )
                          );
                        }}
                        className="h-9 w-full rounded-lg border border-slate-300 px-2 text-xs font-medium"
                      >
                        {insumos.map((ins) => (
                          <option key={ins.id} value={ins.id}>
                            {ins.nombre} ({ins.stock_actual} {ins.unidad_medida})
                          </option>
                        ))}
                      </select>
                    ) : row.tipo === "SERVICIO" && catalogoServicios.length > 0 ? (
                      <select
                        value={row.servicio_id || ""}
                        onChange={(e) => {
                          const found = catalogoServicios.find((s) => s.id === e.target.value);
                          setDraftItems((prev) =>
                            prev.map((r, i) =>
                              i === idx && found
                                ? {
                                    ...r,
                                    servicio_id: found.id,
                                    descripcion: found.nombre,
                                    precio_unitario: Number(found.precio_base || 0),
                                  }
                                : r
                            )
                          );
                        }}
                        className="h-9 w-full rounded-lg border border-slate-300 px-2 text-xs font-medium"
                      >
                        <option value="">Servicio personalizado ({row.descripcion})</option>
                        {catalogoServicios.map((srv) => (
                          <option key={srv.id} value={srv.id}>
                            {srv.nombre} (${Number(srv.precio_base || 0).toLocaleString("es-MX")})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={row.descripcion}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, descripcion: e.target.value } : r
                            )
                          )
                        }
                        className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs"
                        placeholder="Descripción"
                      />
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      value={row.cantidad}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, cantidad: Number(e.target.value) || 0 } : r
                          )
                        )
                      }
                      className="h-9 w-full rounded-lg border border-slate-300 px-2 text-xs font-mono text-center"
                      title="Cantidad"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step="any"
                      value={row.costo_unitario}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, costo_unitario: Number(e.target.value) || 0 }
                              : r
                          )
                        )
                      }
                      className="h-9 w-full rounded-lg border border-slate-300 px-2 text-xs font-mono text-right"
                      title="Costo unitario ($)"
                      placeholder="Costo"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step="any"
                      value={row.precio_unitario}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, precio_unitario: Number(e.target.value) || 0 }
                              : r
                          )
                        )
                      }
                      className="h-9 w-full rounded-lg border border-indigo-300 px-2 text-xs font-mono font-bold text-right"
                      title="Precio venta ($)"
                      placeholder="Venta"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-indigo-200/70">
            <div className="text-xs text-slate-700 flex flex-wrap gap-3 font-mono">
              <span>
                Venta Kit: <strong className="text-slate-950">${previewTotals.totalVenta.toLocaleString("es-MX")}</strong>
              </span>
              <span>
                Costo: <strong>${previewTotals.totalCosto.toLocaleString("es-MX")}</strong>
              </span>
              <span className="text-emerald-700 font-bold">
                Margen: {previewTotals.margenPorcentaje.toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Guardar Kit
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="p-4 sm:p-5">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">Cargando kits...</div>
        ) : kits.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Crea tu primer Kit de Servicio (ej. <strong>Afinación Mayor</strong> o <strong>Cambio de Balatas</strong>) para cotizar en 1 clic.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {kits.map((kit) => {
              const totals = calculateKitTotals(
                kit.kit_servicio_items || [],
                kit.precio_paquete_sugerido
              );
              return (
                <div
                  key={kit.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                          {kit.categoria} · {kit.tiempo_estimado_horas}h
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">{kit.nombre}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteKit(kit)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Eliminar kit"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600">
                      {(kit.kit_servicio_items || []).slice(0, 4).map((it) => (
                        <li key={it.id} className="flex justify-between gap-2">
                          <span className="truncate">
                            • {it.cantidad}× {it.descripcion}
                          </span>
                          <span className="font-mono shrink-0">
                            ${(Number(it.cantidad) * Number(it.precio_unitario)).toLocaleString("es-MX")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-emerald-700 font-bold">
                      Margen {totals.margenPorcentaje.toFixed(0)}%
                    </span>
                    <span className="font-mono text-sm font-black text-slate-900">
                      ${totals.totalVenta.toLocaleString("es-MX")} MXN
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
