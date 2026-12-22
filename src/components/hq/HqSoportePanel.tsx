"use client";

import React, { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Loader2, RefreshCw, CheckCircle2, Clock, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";

interface SoporteTicketRow {
  id: string;
  empresa_id: string;
  asunto: string;
  descripcion: string;
  severidad: string;
  estado: string;
  ruta_actual: string | null;
  respuesta_hq: string | null;
  created_at: string;
}

export function HqSoportePanel({
  empresasMap,
}: {
  empresasMap: Record<string, string>;
}) {
  const [tickets, setTickets] = useState<SoporteTicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterEstado, setFilterEstado] = useState<"TODOS" | "ABIERTO" | "EN_PROCESO" | "RESUELTO">("TODOS");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState("");
  const [saving, setSaving] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("soporte_tickets")
        .select("id, empresa_id, asunto, descripcion, severidad, estado, ruta_actual, respuesta_hq, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      setTickets((data as SoporteTicketRow[]) || []);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error cargando tickets de soporte");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const filtered = tickets.filter((t) =>
    filterEstado === "TODOS" ? true : t.estado === filterEstado
  );

  const handleUpdateTicket = async (
    ticketId: string,
    estado: "EN_PROCESO" | "RESUELTO" | "CERRADO"
  ) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("soporte_tickets")
        .update({
          estado,
          respuesta_hq: respuesta.trim() || undefined,
          resuelto_at: estado === "RESUELTO" || estado === "CERRADO" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ticketId);

      if (error) throw error;
      toast.success(`Ticket actualizado a ${estado}`);
      setSelectedId(null);
      setRespuesta("");
      await loadTickets();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error actualizando ticket");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(["TODOS", "ABIERTO", "EN_PROCESO", "RESUELTO"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterEstado(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                filterEstado === st
                  ? "bg-sky-600 text-white border-sky-500"
                  : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
              }`}
            >
              {st === "TODOS" ? `Todos (${tickets.length})` : st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={loadTickets}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-10 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
          Cargando tickets de soporte...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-10 text-center space-y-2">
          <LifeBuoy className="h-7 w-7 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-300">Sin tickets en esta vista</p>
          <p className="text-xs text-slate-500">
            Los tickets enviados desde el botón Soporte del dashboard aparecerán aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const isCrit = t.severidad === "CRITICA" || t.severidad === "ALTA";
            const isOpen = selectedId === t.id;
            return (
              <div
                key={t.id}
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">{t.asunto}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700">
                        {empresasMap[t.empresa_id] || t.empresa_id.slice(0, 8)}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                          isCrit
                            ? "bg-red-500/20 text-red-300 border border-red-500/30"
                            : "bg-slate-800 text-slate-300 border border-slate-700"
                        }`}
                      >
                        {isCrit && <AlertTriangle className="h-3 w-3" />}
                        {t.severidad}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {t.ruta_actual || "/"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{t.descripcion}</p>
                    {t.respuesta_hq && (
                      <p className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                        Respuesta HQ: {t.respuesta_hq}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-1 rounded-full inline-flex items-center gap-1 ${
                        t.estado === "RESUELTO" || t.estado === "CERRADO"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {t.estado === "RESUELTO" || t.estado === "CERRADO" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                      {t.estado}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(isOpen ? null : t.id);
                        setRespuesta(t.respuesta_hq || "");
                      }}
                      className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      {isOpen ? "Cancelar" : "Gestionar"}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="pt-3 border-t border-slate-800 space-y-2.5">
                    <textarea
                      rows={2}
                      value={respuesta}
                      onChange={(e) => setRespuesta(e.target.value)}
                      placeholder="Nota interna o respuesta para el taller..."
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40 resize-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleUpdateTicket(t.id, "EN_PROCESO")}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Marcar En Proceso
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleUpdateTicket(t.id, "RESUELTO")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Marcar Resuelto
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
