"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  Send,
  Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";

export interface HqTelemetryEventRow {
  id: string;
  empresa_id: string | null;
  tipo_evento: string;
  nivel_severidad: string;
  origen: string;
  payload: Record<string, unknown>;
  resuelto: boolean;
  resuelto_at: string | null;
  n1d_dispatched: boolean;
  created_at: string;
}

export default function HqTelemetryPanel({
  empresasMap,
}: {
  empresasMap: Record<string, string>;
}) {
  const [events, setEvents] = useState<HqTelemetryEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<"PENDIENTES" | "TODOS">("PENDIENTES");
  const [filterSeverity, setFilterSeverity] = useState<string>("TODOS");
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [testingPulse, setTestingPulse] = useState(false);

  const loadEvents = useCallback(async () => {
    try {
      setLoading(true);
      const supabase = createClient();
      let query = supabase
        .from("hq_telemetry_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(80);

      if (filterStatus === "PENDIENTES") {
        query = query.eq("resuelto", false);
      }
      if (filterSeverity !== "TODOS") {
        query = query.eq("nivel_severidad", filterSeverity);
      }

      const { data, error } = await query;
      if (error) throw error;
      setEvents((data as HqTelemetryEventRow[]) || []);
    } catch (e: unknown) {
      toast.error(
        "No se pudo cargar telemetría HQ: " + (e instanceof Error ? e.message : "")
      );
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterSeverity]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleResolve = async (eventId: string) => {
    try {
      setResolvingId(eventId);
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const { error } = await supabase
        .from("hq_telemetry_events")
        .update({
          resuelto: true,
          resuelto_at: new Date().toISOString(),
          resuelto_por: user?.id || null,
        })
        .eq("id", eventId);

      if (error) throw error;
      toast.success("Evento marcado como resuelto.");
      await loadEvents();
    } catch (e: unknown) {
      toast.error("Error al resolver evento: " + (e instanceof Error ? e.message : ""));
    } finally {
      setResolvingId(null);
    }
  };

  const handleTestPulse = async () => {
    try {
      setTestingPulse(true);
      const res = await fetch("/api/n1d/pulse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo_evento: "POS_CUT_CLOSED",
          nivel_severidad: "INFO",
          payload: {
            source: "admin-hq-test",
            message: "Prueba de telemetría local HQ + puente N1D+",
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        n1d_dispatched?: boolean;
      };
      toast.success(
        json.n1d_dispatched
          ? "Pulso guardado en HQ y enviado a N1D+."
          : "Pulso guardado en HQ (N1D+ no respondió o sin secret)."
      );
      await loadEvents();
    } catch {
      toast.error("No se pudo emitir el pulso de prueba.");
    } finally {
      setTestingPulse(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-400" />
            Centro de Telemetría & Alertas (HQ + N1D+)
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Errores P1/Sentry, alertas de riesgo de churn y pulsos operativos persistidos en TallerTrack.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
            {(["PENDIENTES", "TODOS"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilterStatus(s)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  filterStatus === s
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s === "PENDIENTES" ? "Pendientes" : "Todos"}
              </button>
            ))}
          </div>

          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200 font-semibold"
          >
            <option value="TODOS">Severidad: Todas</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="WARNING">WARNING</option>
            <option value="INFO">INFO</option>
          </select>

          <button
            type="button"
            onClick={handleTestPulse}
            disabled={testingPulse}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            {testingPulse ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5 text-emerald-400" />
            )}
            Probar Pulso
          </button>

          <button
            type="button"
            onClick={() => void loadEvents()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
            title="Recargar telemetría"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-800/80 max-h-[480px] overflow-y-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando eventos de telemetría...
          </div>
        ) : events.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Sin eventos {filterStatus === "PENDIENTES" ? "pendientes" : "registrados"} con este filtro.
          </div>
        ) : (
          events.map((ev) => {
            const tenantName = ev.empresa_id ? empresasMap[ev.empresa_id] || ev.empresa_id : "Plataforma";
            const summary =
              typeof ev.payload?.message === "string"
                ? ev.payload.message
                : JSON.stringify(ev.payload).slice(0, 140);

            return (
              <div
                key={ev.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-950/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {ev.nivel_severidad === "CRITICAL" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                        <AlertOctagon className="h-3 w-3" />
                        CRITICAL
                      </span>
                    ) : ev.nivel_severidad === "WARNING" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <AlertTriangle className="h-3 w-3" />
                        WARNING
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30">
                        <Info className="h-3 w-3" />
                        INFO
                      </span>
                    )}

                    <span className="font-mono text-[11px] font-bold text-white">
                      {ev.tipo_evento}
                    </span>
                    <span className="text-[10px] text-slate-400">• {tenantName}</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                        ev.n1d_dispatched
                          ? "bg-emerald-500/10 text-emerald-400"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {ev.n1d_dispatched ? "N1D+ OK" : "Solo HQ"}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 break-words">{summary}</p>
                  <p className="text-[10px] text-slate-500 font-mono">
                    {new Date(ev.created_at).toLocaleString("es-MX")}
                  </p>
                </div>

                <div className="shrink-0">
                  {ev.resuelto ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resuelto
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleResolve(ev.id)}
                      disabled={resolvingId === ev.id}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {resolvingId === ev.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Marcar resuelto
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
