"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Building2,
  Plus,
  Pencil,
  Phone,
  ShieldCheck,
  Loader2,
  Search,
  CircleDot,
  Wrench,
  Cog,
  Package,
  X,
} from "lucide-react";
import { ProveedorService, Proveedor } from "@/services/proveedorService";
import { ProveedorFormModal } from "@/components/proveedores/ProveedorFormModal";

interface ProveedoresConfigSectionProps {
  empresaId: string;
  sucursalId?: string;
}

export const CATEGORIAS_CONFIG = [
  { id: "TODAS", label: "Todos", icon: Building2 },
  { id: "LLANTAS", label: "Llantas y Neumáticos", icon: CircleDot, badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  { id: "SUSPENSION", label: "Suspensión y Refacciones", icon: Wrench, badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  { id: "TORNO_MAQUILA", label: "Torno y Maquilas", icon: Cog, badgeClass: "bg-purple-50 text-purple-700 border-purple-200" },
  { id: "OTROS", label: "Otros Insumos", icon: Package, badgeClass: "bg-zinc-100 text-zinc-700 border-zinc-200" },
];

export function ProveedoresConfigSection({ empresaId, sucursalId }: ProveedoresConfigSectionProps) {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoriaSeleccionada, setCategoriaSeleccionada] = useState<string>("TODAS");
  const [searchQuery, setSearchQuery] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProveedor, setEditingProveedor] = useState<Proveedor | null>(null);

  useEffect(() => {
    if (empresaId) cargarProveedores();
  }, [empresaId]);

  const cargarProveedores = async () => {
    setLoading(true);
    const { data } = await ProveedorService.obtenerProveedores(empresaId);
    setProveedores(data);
    setLoading(false);
  };

  const handleOpenCreate = () => {
    setEditingProveedor(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p: Proveedor) => {
    setEditingProveedor(p);
    setIsModalOpen(true);
  };

  const proveedoresFiltrados = useMemo(() => {
    return proveedores.filter((p) => {
      const matchCat =
        categoriaSeleccionada === "TODAS" ||
        (p.categoria || "SUSPENSION").toUpperCase() === categoriaSeleccionada.toUpperCase();

      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        p.nombre_comercial.toLowerCase().includes(q) ||
        (p.contacto_nombre && p.contacto_nombre.toLowerCase().includes(q)) ||
        (p.telefono && p.telefono.includes(q));

      return matchCat && matchQuery;
    });
  }, [proveedores, categoriaSeleccionada, searchQuery]);

  const conteoPorCategoria = useMemo(() => {
    const counts: Record<string, number> = {
      TODAS: proveedores.length,
      LLANTAS: 0,
      SUSPENSION: 0,
      TORNO_MAQUILA: 0,
      OTROS: 0,
    };
    proveedores.forEach((p) => {
      const cat = (p.categoria || "SUSPENSION").toUpperCase();
      if (counts[cat] !== undefined) {
        counts[cat]++;
      } else {
        counts["OTROS"]++;
      }
    });
    return counts;
  }, [proveedores]);

  return (
    <div className="bg-white border border-zinc-200 rounded-xl shadow-xs overflow-hidden">
      {/* Header */}
      <div className="p-5 bg-zinc-50 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-zinc-900 uppercase tracking-wider flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            Catálogo de Proveedores Categorizados y Condiciones de Crédito
          </h2>
          <p className="text-xs text-zinc-600 mt-1">
            Gestión clasificada entre proveedores de neumáticos, refacciones de suspensión, tornos y otros insumos.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="h-11 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nuevo Proveedor
        </button>
      </div>

      {/* Barra de Filtros: Categorías y Búsqueda */}
      <div className="p-4 border-b border-zinc-100 bg-white flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {CATEGORIAS_CONFIG.map((cat) => {
            const count = conteoPorCategoria[cat.id] || 0;
            const isSelected = categoriaSeleccionada === cat.id;
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaSeleccionada(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  isSelected
                    ? "bg-zinc-900 text-white shadow-xs"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200/70"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isSelected ? "bg-zinc-700 text-white" : "bg-white text-zinc-700 border border-zinc-200"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por nombre o teléfono..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-8 pr-8 text-xs bg-zinc-50 border border-zinc-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-600 focus:bg-white text-zinc-900 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-900 cursor-pointer"
              title="Limpiar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Listado de Proveedores */}
      <div className="divide-y divide-zinc-100">
        {loading ? (
          <div className="py-12 flex justify-center text-zinc-500">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : proveedoresFiltrados.length === 0 ? (
          <div className="py-12 text-center text-zinc-500 text-xs">
            {searchQuery
              ? `No se encontraron proveedores que coincidan con "${searchQuery}".`
              : "No hay proveedores registrados en esta categoría."}
          </div>
        ) : (
          proveedoresFiltrados.map((p) => {
            const cat = (p.categoria || "SUSPENSION").toUpperCase();
            const isLlanta = cat === "LLANTAS";
            const isSuspension = cat === "SUSPENSION";
            const isTorno = cat === "TORNO_MAQUILA";

            return (
              <div
                key={p.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/70 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-zinc-900 text-sm tracking-tight">
                      {p.nombre_comercial}
                    </span>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                        isLlanta
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : isSuspension
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : isTorno
                          ? "bg-purple-50 text-purple-700 border-purple-200"
                          : "bg-zinc-100 text-zinc-700 border-zinc-200"
                      }`}
                    >
                      {isLlanta && <CircleDot className="w-3 h-3 text-blue-600" />}
                      {isSuspension && <Wrench className="w-3 h-3 text-amber-600" />}
                      {isTorno && <Cog className="w-3 h-3 text-purple-600" />}
                      <span>
                        {isLlanta
                          ? "Llantas"
                          : isSuspension
                          ? "Suspensión y Refacciones"
                          : isTorno
                          ? "Torno y Maquilas"
                          : "Otros Insumos"}
                      </span>
                    </span>

                    {p.dias_credito > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                        {p.dias_credito} días crédito
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-700">
                        Contado
                      </span>
                    )}

                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> {p.meses_garantia_default}m garantía
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600">
                    {p.contacto_nombre && (
                      <span>
                        Contacto: <strong className="text-zinc-900">{p.contacto_nombre}</strong>
                      </span>
                    )}
                    {p.telefono && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3 text-zinc-500" />
                        <span className="tabular-nums font-mono">{p.telefono}</span>
                      </span>
                    )}
                    {p.limite_credito > 0 && (
                      <span className="text-zinc-700 font-medium">
                        Límite: ${Number(p.limite_credito).toLocaleString("es-MX")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] text-zinc-600 uppercase font-semibold block">
                      Saldo Deudor
                    </span>
                    <span
                      className={`font-black text-sm tabular-nums font-mono ${
                        p.saldo_deudor_actual > 0 ? "text-amber-700" : "text-emerald-700"
                      }`}
                    >
                      ${Number(p.saldo_deudor_actual || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(p)}
                    className="p-2 text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors cursor-pointer"
                    title="Editar proveedor"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ProveedorFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        empresaId={empresaId}
        sucursalId={sucursalId}
        proveedorEditar={editingProveedor}
        defaultCategoria={categoriaSeleccionada}
        onSaved={() => {
          cargarProveedores();
        }}
      />
    </div>
  );
}
