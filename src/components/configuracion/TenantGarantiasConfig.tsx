"use client";

import React, { useState, useEffect } from "react";
import { ShieldCheck, Plus, Trash2, Loader2, Check, X } from "lucide-react";
import { toast } from "sonner";
import {
  TenantGarantiasService,
  TenantPlazoGarantia,
  DEFAULT_GARANTIA_PLAZOS,
} from "@/services/tenantGarantiasService";

interface TenantGarantiasConfigProps {
  empresaId: string;
}

export function TenantGarantiasConfig({ empresaId }: TenantGarantiasConfigProps) {
  const [plazos, setPlazos] = useState<TenantPlazoGarantia[]>([]);
  const [loading, setLoading] = useState(true);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNombre, setEditingNombre] = useState("");

  const cargarPlazos = async () => {
    setLoading(true);
    const { data } = await TenantGarantiasService.obtenerTodosLosPlazos(empresaId);
    setPlazos(data);
    setLoading(false);
  };

  useEffect(() => {
    if (empresaId) {
      cargarPlazos();
    }
  }, [empresaId]);

  const handleAgregar = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = nuevoNombre.trim();
    if (!nombre) return;

    setSaving(true);
    const nextOrden = plazos.length > 0 ? Math.max(...plazos.map((p) => p.orden)) + 1 : 1;
    const { data, error } = await TenantGarantiasService.crearPlazo({
      empresa_id: empresaId,
      nombre,
      orden: nextOrden,
      activo: true,
    });
    setSaving(false);

    if (error || !data) {
      toast.error(error || "No se pudo agregar el plazo de garantía");
      return;
    }

    setPlazos((prev) => [...prev, data]);
    setNuevoNombre("");
    toast.success("Plazo de garantía agregado");
  };

  const handleSeedDefaults = async () => {
    setSaving(true);
    for (let i = 0; i < DEFAULT_GARANTIA_PLAZOS.length; i++) {
      await TenantGarantiasService.crearPlazo({
        empresa_id: empresaId,
        nombre: DEFAULT_GARANTIA_PLAZOS[i],
        orden: i + 1,
        activo: true,
      });
    }
    setSaving(false);
    await cargarPlazos();
    toast.success("Plazos sugeridos cargados");
  };

  const handleToggleActivo = async (plazo: TenantPlazoGarantia) => {
    const { data, error } = await TenantGarantiasService.actualizarPlazo(plazo.id, {
      activo: !plazo.activo,
    });
    if (error || !data) {
      toast.error("No se pudo actualizar el estado");
      return;
    }
    setPlazos((prev) => prev.map((p) => (p.id === plazo.id ? data : p)));
  };

  const handleGuardarEdicion = async (id: string) => {
    const nombre = editingNombre.trim();
    if (!nombre) {
      setEditingId(null);
      return;
    }
    const { data, error } = await TenantGarantiasService.actualizarPlazo(id, { nombre });
    if (error || !data) {
      toast.error("No se pudo actualizar el plazo");
      return;
    }
    setPlazos((prev) => prev.map((p) => (p.id === id ? data : p)));
    setEditingId(null);
    toast.success("Plazo actualizado");
  };

  const handleEliminar = async (id: string) => {
    const { error } = await TenantGarantiasService.eliminarPlazo(id);
    if (error) {
      toast.error("No se pudo eliminar el plazo");
      return;
    }
    setPlazos((prev) => prev.filter((p) => p.id !== id));
    toast.success("Plazo eliminado");
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <ShieldCheck size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Catálogo de Plazos de Garantía
            </h3>
            <p className="text-xs text-slate-500">
              Administra las opciones de garantía disponibles al agregar refacciones o conceptos en una orden.
            </p>
          </div>
        </div>
        {plazos.length === 0 && !loading && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSeedDefaults}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Cargar plazos sugeridos
          </button>
        )}
      </div>

      <div className="p-6 space-y-4">
        <form onSubmit={handleAgregar} className="flex items-center gap-2">
          <input
            type="text"
            value={nuevoNombre}
            onChange={(e) => setNuevoNombre(e.target.value)}
            placeholder="Ej. 15 días, 4 meses, 18 meses, Garantía de por vida..."
            className="flex-1 h-12 px-3.5 rounded-xl border border-zinc-300 text-sm text-zinc-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={saving || !nuevoNombre.trim()}
            className="h-12 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Agregar plazo
          </button>
        </form>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-slate-500 text-xs">
            <Loader2 size={16} className="animate-spin" /> Cargando plazos de garantía...
          </div>
        ) : plazos.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            No hay plazos personalizados aún. Agrega uno arriba o carga los plazos sugeridos.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {plazos.map((plazo) => (
              <div
                key={plazo.id}
                className="px-4 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/60"
              >
                {editingId === plazo.id ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      value={editingNombre}
                      onChange={(e) => setEditingNombre(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleGuardarEdicion(plazo.id);
                        else if (e.key === "Escape") setEditingId(null);
                      }}
                      className="flex-1 h-9 px-2.5 rounded-lg border border-blue-500 text-sm font-semibold text-zinc-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleGuardarEdicion(plazo.id)}
                      className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      title="Guardar"
                    >
                      <Check size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                      title="Cancelar"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(plazo.id);
                      setEditingNombre(plazo.nombre);
                    }}
                    className={`text-left text-sm font-semibold cursor-pointer hover:text-blue-700 ${
                      plazo.activo ? "text-zinc-900" : "text-slate-400 line-through"
                    }`}
                    title="Clic para editar nombre"
                  >
                    {plazo.nombre}
                  </button>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleActivo(plazo)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      plazo.activo
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                        : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                    }`}
                  >
                    {plazo.activo ? "Activo" : "Inactivo"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEliminar(plazo.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Eliminar plazo"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
