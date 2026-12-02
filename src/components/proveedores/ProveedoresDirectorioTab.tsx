"use client";

import React, { useMemo } from "react";
import {
  Building2,
  CircleDot,
  Wrench,
  Cog,
  Package,
  Search,
  X,
  LayoutGrid,
  List,
  Phone,
  MessageSquare,
  DollarSign,
  Pencil,
  Trash2,
  AlertTriangle,
  ArrowUpDown,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import { SkeletonCard, SkeletonTableRow } from "@/components/ui/Skeleton";
import type { Proveedor, CompraConProveedor } from "@/services/proveedorService";
import {
  CATEGORIAS_PROVEEDOR,
  getCategoriaConfig,
  getLocalDateString,
} from "@/lib/proveedoresUtils";

export type DirectorioSortKey = "saldo_desc" | "nombre_asc" | "nombre_desc" | "limite_desc";

interface ProveedoresDirectorioTabProps {
  proveedores: Proveedor[];
  compras: CompraConProveedor[];
  loading: boolean;
  categoriaSeleccionada: string;
  onCategoriaChange: (cat: string) => void;
  soloConDeuda: boolean;
  onSoloConDeudaChange: (val: boolean) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  viewMode: "cards" | "table";
  onViewModeChange: (mode: "cards" | "table") => void;
  sortKey: DirectorioSortKey;
  onSortKeyChange: (key: DirectorioSortKey) => void;
  onVerEstadoCuenta: (proveedorId: string) => void;
  onAbonarProveedor: (proveedorId: string) => void;
  onEditarProveedor: (proveedor: Proveedor) => void;
  onEliminarProveedor: (proveedor: Proveedor) => void;
}

const SORT_OPTIONS: SelectOption<DirectorioSortKey>[] = [
  { value: "saldo_desc", label: "Ordenar: Mayor deuda" },
  { value: "nombre_asc", label: "Ordenar: Nombre A–Z" },
  { value: "nombre_desc", label: "Ordenar: Nombre Z–A" },
  { value: "limite_desc", label: "Ordenar: Mayor límite" },
];

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LLANTAS: CircleDot,
  SUSPENSION: Wrench,
  TORNO_MAQUILA: Cog,
  OTROS: Package,
};

export const ProveedoresDirectorioTab = React.memo(function ProveedoresDirectorioTab({
  proveedores,
  compras,
  loading,
  categoriaSeleccionada,
  onCategoriaChange,
  soloConDeuda,
  onSoloConDeudaChange,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  sortKey,
  onSortKeyChange,
  onVerEstadoCuenta,
  onAbonarProveedor,
  onEditarProveedor,
  onEliminarProveedor,
}: ProveedoresDirectorioTabProps) {
  const hoy = getLocalDateString();

  // Conteos en una sola pasada O(N)
  const { categoryCounts, conDeudaCount } = useMemo(() => {
    const counts: Record<string, number> = {
      TODAS: proveedores.length,
      LLANTAS: 0,
      SUSPENSION: 0,
      TORNO_MAQUILA: 0,
      OTROS: 0,
    };
    let deuda = 0;
    for (const p of proveedores) {
      const cat = (p.categoria || "SUSPENSION").toUpperCase();
      if (counts[cat] !== undefined) counts[cat] += 1;
      else counts.OTROS += 1;
      if (Number(p.saldo_deudor_actual || 0) > 0) deuda += 1;
    }
    return { categoryCounts: counts, conDeudaCount: deuda };
  }, [proveedores]);

  // Mapa de notas vencidas por proveedor en O(M)
  const vencidasPorProveedor = useMemo(() => {
    const map = new Map<string, { vencidas: number; montoVencido: number }>();
    for (const c of compras) {
      if (c.estatus_pago === "CANCELADO") continue;
      const saldo = Number(c.monto_saldo_pendiente || 0);
      if (saldo <= 0 || !c.fecha_limite_pago) continue;
      if (c.fecha_limite_pago < hoy) {
        const prev = map.get(c.proveedor_id) || { vencidas: 0, montoVencido: 0 };
        prev.vencidas += 1;
        prev.montoVencido += saldo;
        map.set(c.proveedor_id, prev);
      }
    }
    return map;
  }, [compras, hoy]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return proveedores
      .filter((prov) => {
        if (soloConDeuda && Number(prov.saldo_deudor_actual || 0) <= 0) return false;
        const cat = (prov.categoria || "SUSPENSION").toUpperCase();
        if (categoriaSeleccionada !== "TODAS" && cat !== categoriaSeleccionada.toUpperCase()) {
          return false;
        }
        if (q) {
          const matchNombre = prov.nombre_comercial.toLowerCase().includes(q);
          const matchContacto = prov.contacto_nombre?.toLowerCase().includes(q) || false;
          const matchTel = prov.telefono?.includes(q) || false;
          const matchRfc = prov.rfc?.toLowerCase().includes(q) || false;
          if (!matchNombre && !matchContacto && !matchTel && !matchRfc) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortKey === "saldo_desc") {
          const diff = Number(b.saldo_deudor_actual || 0) - Number(a.saldo_deudor_actual || 0);
          if (diff !== 0) return diff;
          return a.nombre_comercial.localeCompare(b.nombre_comercial);
        }
        if (sortKey === "limite_desc") {
          const diff = Number(b.limite_credito || 0) - Number(a.limite_credito || 0);
          if (diff !== 0) return diff;
          return a.nombre_comercial.localeCompare(b.nombre_comercial);
        }
        if (sortKey === "nombre_desc") {
          return b.nombre_comercial.localeCompare(a.nombre_comercial);
        }
        return a.nombre_comercial.localeCompare(b.nombre_comercial);
      });
  }, [proveedores, soloConDeuda, categoriaSeleccionada, searchQuery, sortKey]);

  const renderCard = (prov: Proveedor) => {
    const catCfg = getCategoriaConfig(prov.categoria);
    const CatIcon = CATEGORY_ICON_MAP[catCfg.id] || Package;
    const saldo = Number(prov.saldo_deudor_actual || 0);
    const limite = Number(prov.limite_credito || 0);
    const tieneDeuda = saldo > 0;
    const vencInfo = vencidasPorProveedor.get(prov.id);
    const porcentajeCreditoUsado =
      limite > 0 ? Math.min(100, Math.round((saldo / limite) * 100)) : 0;

    return (
      <div
        key={prov.id}
        className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-xs flex flex-col justify-between hover:border-zinc-300 transition-colors"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                <Badge variant={catCfg.badgeVariant} size="sm">
                  <CatIcon className="w-3 h-3" />
                  {catCfg.shortLabel}
                </Badge>
                {vencInfo && vencInfo.vencidas > 0 && (
                  <Badge variant="destructive" size="sm" dot>
                    {vencInfo.vencidas} vencida{vencInfo.vencidas > 1 ? "s" : ""}
                  </Badge>
                )}
              </div>
              <h3 className="font-bold text-zinc-900 text-base truncate">{prov.nombre_comercial}</h3>
              {prov.razon_social && (
                <p className="text-xs text-zinc-600 line-clamp-1">{prov.razon_social}</p>
              )}
              {prov.rfc && (
                <p className="text-[11px] text-zinc-600 font-mono mt-0.5">RFC: {prov.rfc}</p>
              )}
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEditarProveedor(prov)}
                  className="p-2 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                  title={`Editar ${prov.nombre_comercial}`}
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onEliminarProveedor(prov)}
                  className="p-2 text-zinc-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  title={`Eliminar ${prov.nombre_comercial}`}
                  aria-label={`Eliminar proveedor ${prov.nombre_comercial}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {prov.dias_credito > 0 ? (
                <Badge variant="outline" size="sm" className="font-mono">
                  {prov.dias_credito}d crédito
                </Badge>
              ) : (
                <Badge variant="neutral" size="sm">
                  Contado
                </Badge>
              )}
              <Badge variant="success" size="sm" dot>
                {prov.meses_garantia_default}m garantía
              </Badge>
            </div>
          </div>

          {/* Finanzas & Crédito */}
          <div className="mt-4 p-3.5 bg-zinc-50 rounded-xl border border-zinc-200/80 space-y-2">
            <div className="flex justify-between items-baseline">
              <span className="text-xs text-zinc-700 font-semibold">Saldo Deudor:</span>
              <span
                className={`font-black text-lg font-mono tabular-nums ${
                  vencInfo && vencInfo.vencidas > 0
                    ? "text-rose-700"
                    : tieneDeuda
                    ? "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                ${saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </span>
            </div>

            {limite > 0 && (
              <div>
                <div className="flex justify-between text-[11px] text-zinc-700 font-mono font-medium">
                  <span>Límite: ${limite.toLocaleString("es-MX")}</span>
                  <span>{porcentajeCreditoUsado}% usado</span>
                </div>
                <div className="w-full h-2 bg-zinc-200 rounded-full overflow-hidden mt-1">
                  <div
                    className={`h-full rounded-full transition-all ${
                      porcentajeCreditoUsado > 80 ? "bg-rose-600" : "bg-blue-600"
                    }`}
                    style={{ width: `${porcentajeCreditoUsado}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Contacto */}
          <div className="mt-3 space-y-1.5 text-xs text-zinc-700">
            {prov.contacto_nombre && (
              <p className="text-xs text-zinc-700">
                Asesor: <strong className="text-zinc-900">{prov.contacto_nombre}</strong>
              </p>
            )}
            {prov.telefono && (
              <div className="flex items-center justify-between pt-0.5">
                <span className="flex items-center gap-1.5 text-xs text-zinc-700 font-mono">
                  <Phone className="w-3.5 h-3.5 text-zinc-500" /> {prov.telefono}
                </span>
                {prov.whatsapp && (
                  <a
                    href={`https://wa.me/${prov.whatsapp.replace(/[^0-9]/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Acciones Táctiles (>= 44px-48px) */}
        <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center gap-2">
          <Button
            variant="secondary"
            size="default"
            className="flex-1 h-11 font-bold text-xs"
            onClick={() => onVerEstadoCuenta(prov.id)}
          >
            Estado de Cuenta
          </Button>
          {tieneDeuda && (
            <Button
              variant="success"
              size="default"
              className="h-11 px-4 font-bold text-xs"
              onClick={() => onAbonarProveedor(prov.id)}
              leftIcon={<DollarSign className="w-4 h-4" />}
            >
              Abonar
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra de Filtros, Ordenamiento y Selector de Vista */}
      <div className="bg-white p-3.5 rounded-2xl border border-zinc-200 shadow-2xs space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onSoloConDeudaChange(!soloConDeuda)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer border ${
              soloConDeuda
                ? "bg-amber-600 text-white border-amber-700 shadow-xs"
                : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Con Saldo Deudor</span>
            <span
              className={`text-[11px] px-1.5 rounded-full font-mono font-bold ${
                soloConDeuda ? "bg-amber-800 text-white" : "bg-white text-amber-900 border border-amber-200"
              }`}
            >
              {conDeudaCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onCategoriaChange("TODAS")}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
              categoriaSeleccionada === "TODAS"
                ? "bg-zinc-900 text-white shadow-xs"
                : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Todos</span>
            <span
              className={`text-[11px] px-1.5 rounded-full font-mono font-bold ${
                categoriaSeleccionada === "TODAS"
                  ? "bg-zinc-700 text-white"
                  : "bg-white text-zinc-700 border border-zinc-200"
              }`}
            >
              {categoryCounts.TODAS}
            </span>
          </button>

          {CATEGORIAS_PROVEEDOR.map((cat) => {
            const isSelected = categoriaSeleccionada === cat.id;
            const Icon = CATEGORY_ICON_MAP[cat.id] || Package;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoriaChange(cat.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  isSelected
                    ? "bg-zinc-900 text-white shadow-xs"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.shortLabel}</span>
                <span
                  className={`text-[11px] px-1.5 rounded-full font-mono font-bold ${
                    isSelected
                      ? "bg-zinc-700 text-white"
                      : "bg-white text-zinc-700 border border-zinc-200"
                  }`}
                >
                  {categoryCounts[cat.id] || 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-100">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar proveedor, contacto, teléfono o RFC..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full h-11 pl-10 pr-9 text-xs sm:text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:bg-white text-zinc-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <CustomSelect
              value={sortKey}
              onChange={onSortKeyChange}
              options={SORT_OPTIONS}
              variant="default"
              triggerClassName="h-11 min-w-[190px]"
            />

            {/* View Toggle solo visible en escritorio (lg+) */}
            <div className="hidden lg:inline-flex items-center bg-zinc-100 border border-zinc-200 rounded-xl p-1 shrink-0">
              <button
                type="button"
                onClick={() => onViewModeChange("cards")}
                className={`p-2 rounded-lg text-xs font-semibold flex items-center transition-all cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white text-zinc-900 shadow-2xs font-bold"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
                title="Vista en Tarjetas"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange("table")}
                className={`p-2 rounded-lg text-xs font-semibold flex items-center transition-all cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white text-zinc-900 shadow-2xs font-bold"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
                title="Vista en Tabla Densa"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Contenido */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="py-16 text-center text-zinc-600 text-sm bg-white rounded-2xl border border-zinc-200 space-y-2">
          <p className="font-semibold">No se encontraron proveedores con los filtros actuales.</p>
          {(soloConDeuda || categoriaSeleccionada !== "TODAS" || searchQuery) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onSoloConDeudaChange(false);
                onCategoriaChange("TODAS");
                onSearchChange("");
              }}
            >
              Restablecer filtros
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Móvil / Tablet (< 1024px) SIEMPRE Tarjetas; Escritorio según viewMode */}
          <div
            className={
              viewMode === "cards"
                ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                : "grid grid-cols-1 md:grid-cols-2 gap-4 lg:hidden"
            }
          >
            {filteredAndSorted.map(renderCard)}
          </div>

          {viewMode === "table" && (
            <div className="hidden lg:block bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-700 uppercase tracking-wider">
                    <tr>
                      <th
                        className="py-3 px-4 cursor-pointer hover:text-zinc-900 select-none"
                        onClick={() =>
                          onSortKeyChange(sortKey === "nombre_asc" ? "nombre_desc" : "nombre_asc")
                        }
                      >
                        <div className="flex items-center gap-1.5">
                          <span>Proveedor</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </div>
                      </th>
                      <th className="py-3 px-3">Categoría</th>
                      <th className="py-3 px-3">Condiciones</th>
                      <th className="py-3 px-3">Contacto</th>
                      <th
                        className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 select-none"
                        onClick={() => onSortKeyChange("limite_desc")}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <span>Límite Crédito</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </div>
                      </th>
                      <th
                        className="py-3 px-4 text-right cursor-pointer hover:text-zinc-900 select-none"
                        onClick={() => onSortKeyChange("saldo_desc")}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <span>Saldo Deudor</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </div>
                      </th>
                      <th className="py-3 px-4 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredAndSorted.map((prov) => {
                      const catCfg = getCategoriaConfig(prov.categoria);
                      const CatIcon = CATEGORY_ICON_MAP[catCfg.id] || Package;
                      const saldo = Number(prov.saldo_deudor_actual || 0);
                      const tieneDeuda = saldo > 0;
                      const vencInfo = vencidasPorProveedor.get(prov.id);

                      return (
                        <tr key={prov.id} className="hover:bg-zinc-50 transition-colors">
                          <td className="py-3 px-4 font-semibold text-zinc-900">
                            <div className="flex items-center gap-2">
                              <span>{prov.nombre_comercial}</span>
                              {vencInfo && vencInfo.vencidas > 0 && (
                                <Badge variant="destructive" size="sm">
                                  {vencInfo.vencidas} venc.
                                </Badge>
                              )}
                            </div>
                            {prov.razon_social && (
                              <div className="text-[11px] text-zinc-600 font-normal truncate max-w-[220px]">
                                {prov.razon_social}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <Badge variant={catCfg.badgeVariant} size="sm">
                              <CatIcon className="w-3 h-3" />
                              {catCfg.shortLabel}
                            </Badge>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              {prov.dias_credito > 0 ? (
                                <Badge variant="outline" size="sm" className="font-mono">
                                  {prov.dias_credito}d
                                </Badge>
                              ) : (
                                <Badge variant="neutral" size="sm">
                                  Contado
                                </Badge>
                              )}
                              <span className="text-[11px] text-zinc-600">
                                {prov.meses_garantia_default}m g.
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-zinc-700">
                            <div className="text-xs font-medium text-zinc-900">
                              {prov.contacto_nombre || "—"}
                            </div>
                            {prov.telefono && (
                              <div className="text-[11px] text-zinc-600 font-mono">
                                {prov.telefono}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-800">
                            {prov.limite_credito > 0 ? (
                              `$${Number(prov.limite_credito).toLocaleString("es-MX", {
                                minimumFractionDigits: 2,
                              })}`
                            ) : (
                              <span className="text-zinc-500">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                            <span
                              className={
                                vencInfo && vencInfo.vencidas > 0
                                  ? "text-rose-700"
                                  : tieneDeuda
                                  ? "text-amber-800"
                                  : "text-emerald-700"
                              }
                            >
                              ${saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => onVerEstadoCuenta(prov.id)}
                              >
                                Cuenta
                              </Button>
                              {tieneDeuda && (
                                <Button
                                  variant="success"
                                  size="sm"
                                  onClick={() => onAbonarProveedor(prov.id)}
                                  leftIcon={<DollarSign className="w-3.5 h-3.5" />}
                                >
                                  Abonar
                                </Button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditarProveedor(prov)}
                                className="p-2 rounded-lg text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
                                title="Editar proveedor"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onEliminarProveedor(prov)}
                                className="p-2 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Eliminar proveedor"
                                aria-label={`Eliminar proveedor ${prov.nombre_comercial}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                              {prov.whatsapp && (
                                <a
                                  href={`https://wa.me/${prov.whatsapp.replace(/[^0-9]/g, "")}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors"
                                  title="Enviar WhatsApp"
                                >
                                  <MessageSquare className="w-4 h-4" />
                                </a>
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
          )}
        </>
      )}
    </div>
  );
});
