"use client";

import React, { useMemo, useState } from "react";
import { Search, ShieldCheck, Eye, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { Proveedor, CompraConProveedor } from "@/services/proveedorService";

interface GarantiasBodegaTabProps {
  proveedores: Proveedor[];
  compras: CompraConProveedor[];
  loading: boolean;
  filtroGarantia: string;
  onFiltroGarantiaChange: (estatus: string) => void;
  selectedProveedorId: string;
  onProveedorChange: (provId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenTicketDetalle: (compra: CompraConProveedor) => void;
  onCambiarEstatusGarantia: (
    compraId: string,
    nuevoEstatus: "VIGENTE" | "EXPIRADA" | "EN_RECLAMACION" | "APLICADA" | "RECHAZADA"
  ) => Promise<void>;
}

const GARANTIA_STATUS_OPTIONS: SelectOption<string>[] = [
  { value: "VIGENTE", label: "Vigente", dotColor: "bg-emerald-500" },
  { value: "EN_RECLAMACION", label: "En Reclamación (Con Proveedor)", dotColor: "bg-amber-500" },
  { value: "APLICADA", label: "Garantía Aplicada (Cambio recibido)", dotColor: "bg-blue-500" },
  { value: "RECHAZADA", label: "Rechazada por Proveedor", dotColor: "bg-rose-500" },
  { value: "EXPIRADA", label: "Expirada", dotColor: "bg-zinc-400" },
];

const FILTROS_PILLS = [
  { id: "TODAS", label: "Todas" },
  { id: "VIGENTE", label: "Vigentes" },
  { id: "EN_RECLAMACION", label: "En Reclamación" },
  { id: "APLICADA", label: "Aplicadas" },
  { id: "RECHAZADA", label: "Rechazadas" },
  { id: "EXPIRADA", label: "Expiradas" },
];

export const GarantiasBodegaTab = React.memo(function GarantiasBodegaTab({
  proveedores,
  compras,
  loading,
  filtroGarantia,
  onFiltroGarantiaChange,
  selectedProveedorId,
  onProveedorChange,
  searchQuery,
  onSearchChange,
  onOpenTicketDetalle,
  onCambiarEstatusGarantia,
}: GarantiasBodegaTabProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const proveedorOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "TODOS", label: "Todos los Proveedores" },
      ...proveedores.map((p) => ({ value: p.id, label: p.nombre_comercial })),
    ],
    [proveedores]
  );

  // Excluir tickets cancelados de la bodega de garantías
  const comprasActivas = useMemo(
    () => compras.filter((c) => c.estatus_pago !== "CANCELADO"),
    [compras]
  );

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {
      TODAS: 0,
      VIGENTE: 0,
      EN_RECLAMACION: 0,
      APLICADA: 0,
      RECHAZADA: 0,
      EXPIRADA: 0,
    };
    for (const c of comprasActivas) {
      if (selectedProveedorId !== "TODOS" && c.proveedor_id !== selectedProveedorId) continue;
      map.TODAS += 1;
      const st = c.estatus_garantia || "VIGENTE";
      if (map[st] !== undefined) map[st] += 1;
    }
    return map;
  }, [comprasActivas, selectedProveedorId]);

  const garantiasList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return comprasActivas.filter((c) => {
      if (selectedProveedorId !== "TODOS" && c.proveedor_id !== selectedProveedorId) return false;
      if (filtroGarantia !== "TODAS" && c.estatus_garantia !== filtroGarantia) return false;
      if (q) {
        const matchFolio = c.folio_ticket_nota.toLowerCase().includes(q);
        const matchDesc = c.descripcion.toLowerCase().includes(q);
        const matchProv = c.proveedor?.nombre_comercial.toLowerCase().includes(q) || false;
        if (!matchFolio && !matchDesc && !matchProv) return false;
      }
      return true;
    });
  }, [comprasActivas, selectedProveedorId, filtroGarantia, searchQuery]);

  const handleStatusChange = async (compraId: string, val: string) => {
    setUpdatingId(compraId);
    try {
      await onCambiarEstatusGarantia(compraId, val as any);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-2xs space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FILTROS_PILLS.map((pill) => {
            const isSelected = filtroGarantia === pill.id;
            const count = statusCounts[pill.id] || 0;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => onFiltroGarantiaChange(pill.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`text-[11px] px-1.5 rounded-full font-mono ${
                    isSelected
                      ? "bg-zinc-700 text-white"
                      : "bg-white text-zinc-700 border border-zinc-200"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-100">
          <CustomSelect
            value={selectedProveedorId}
            onChange={onProveedorChange}
            options={proveedorOptions}
            searchable
            searchPlaceholder="Buscar proveedor..."
            variant="default"
            triggerClassName="h-11 min-w-[220px]"
          />

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Buscar ticket, refacción o proveedor..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full h-11 pl-10 pr-9 bg-zinc-50 border border-zinc-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-zinc-900"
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
        </div>
      </div>

      {/* Grid de Fichas de Garantía */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
      ) : garantiasList.length === 0 ? (
        <div className="py-16 text-center text-zinc-600 text-sm bg-white rounded-2xl border border-zinc-200">
          No se encontraron refacciones o tickets con los filtros de garantía seleccionados.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {garantiasList.map((compra) => {
            const isVigente = compra.estatus_garantia === "VIGENTE";
            const isReclamacion = compra.estatus_garantia === "EN_RECLAMACION";
            const isAplicada = compra.estatus_garantia === "APLICADA";
            const isRechazada = compra.estatus_garantia === "RECHAZADA";

            return (
              <div
                key={compra.id}
                className="bg-white rounded-2xl border border-zinc-200 shadow-xs p-5 flex flex-col justify-between hover:border-zinc-300 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-zinc-900 bg-zinc-100 px-2.5 py-1 rounded-lg border border-zinc-200">
                      Nota #{compra.folio_ticket_nota}
                    </span>

                    <Badge
                      variant={
                        isVigente
                          ? "success"
                          : isReclamacion
                          ? "warning"
                          : isAplicada
                          ? "info"
                          : isRechazada
                          ? "destructive"
                          : "neutral"
                      }
                      size="sm"
                      dot
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {compra.estatus_garantia.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  <h4 className="font-bold text-zinc-900 text-sm mt-3 line-clamp-2">
                    {compra.descripcion}
                  </h4>
                  <p className="text-xs text-zinc-600 font-semibold mt-0.5">
                    Proveedor:{" "}
                    <span className="text-zinc-900">
                      {compra.proveedor?.nombre_comercial || "Proveedor"}
                    </span>
                  </p>

                  <div className="mt-4 p-3.5 bg-zinc-50 rounded-xl border border-zinc-200/70 space-y-1.5 text-xs text-zinc-700">
                    <div className="flex justify-between">
                      <span>Fecha de compra:</span>
                      <strong className="text-zinc-900 font-mono">{compra.fecha_compra}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Plazo de garantía:</span>
                      <strong className="text-zinc-900">{compra.meses_garantia} mes(es)</strong>
                    </div>
                    {compra.fecha_vencimiento_garantia && (
                      <div className="flex justify-between pt-1.5 border-t border-zinc-200">
                        <span className="font-semibold text-zinc-800">Vence:</span>
                        <strong
                          className={`font-mono ${
                            isVigente ? "text-emerald-700" : "text-zinc-700"
                          }`}
                        >
                          {compra.fecha_vencimiento_garantia}
                        </strong>
                      </div>
                    )}
                    <div className="flex justify-between pt-1">
                      <span>Costo refacción:</span>
                      <strong className="text-zinc-900 font-mono">
                        ${Number(compra.monto_costo).toLocaleString("es-MX", {
                          minimumFractionDigits: 2,
                        })}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-100 space-y-2.5">
                  <Button
                    variant="default"
                    size="default"
                    onClick={() => onOpenTicketDetalle(compra)}
                    className="w-full h-11 bg-zinc-900 hover:bg-zinc-800 border-zinc-900 text-xs font-bold"
                    leftIcon={<Eye className="w-4 h-4 text-sky-400" />}
                  >
                    <span>Ver Detalle del Ticket</span>
                    {compra.evidencia_url && (
                      <span
                        className="w-2 h-2 rounded-full bg-emerald-400 ml-1"
                        title="Tiene comprobante digital"
                      />
                    )}
                  </Button>

                  <CustomSelect
                    value={compra.estatus_garantia}
                    onChange={(val) => handleStatusChange(compra.id, val)}
                    options={GARANTIA_STATUS_OPTIONS}
                    disabled={updatingId === compra.id}
                    variant="default"
                    className="w-full"
                    triggerClassName="w-full h-10 text-xs font-semibold"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
