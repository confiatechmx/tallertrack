"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BellRing,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Trash2,
  Save,
  Loader2,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { useTenant } from "@/context/TenantContext";
import {
  recordatoriosService,
  type RecordatorioLogRow,
  type RecordatorioReglaRow,
} from "@/services/recordatoriosService";
import { buildWaMeUrl } from "@/lib/whatsappDual";

const ADMIN_ROLES = new Set([
  "admin",
  "administrador",
  "owner",
  "dueño",
  "dueno",
  "gerente",
  "superadmin",
  "super_admin",
]);

type StatusFilter = "TODOS" | "PENDIENTE" | "ENVIADO" | "FALLIDO" | "DESCARTADO";

export function RecordatoriosPreventivosPanel() {
  const { empresa, perfil } = useTenant();
  const isAdmin = ADMIN_ROLES.has(String(perfil?.rol || "").trim().toLowerCase());

  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);

  const [reglas, setReglas] = useState<RecordatorioReglaRow[]>([]);
  const [logs, setLogs] = useState<RecordatorioLogRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("PENDIENTE");
  const [waMode, setWaMode] = useState<"META_WABA_CLOUD" | "WA_ME_MANUAL">("WA_ME_MANUAL");
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [draftRule, setDraftRule] = useState<{
    dias_intervalo: number;
    km_intervalo: string;
    plantilla_mensaje: string;
    waba_template_name: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!empresa?.id) return;
    setLoading(true);
    try {
      const [rulesData, logsData, waRes] = await Promise.all([
        recordatoriosService.getOrSeedReglas(empresa.id, isAdmin),
        recordatoriosService.listLogs(empresa.id, "TODOS"),
        fetch("/api/integrations/whatsapp")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      setReglas(rulesData);
      setLogs(logsData);
      if (waRes?.mode === "META_WABA_CLOUD") {
        setWaMode("META_WABA_CLOUD");
      } else {
        setWaMode("WA_ME_MANUAL");
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Error cargando recordatorios preventivos."
      );
    } finally {
      setLoading(false);
    }
  }, [empresa?.id, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const pendientes = logs.filter((l) => l.estatus === "PENDIENTE").length;
    const fallidos = logs.filter((l) => l.estatus === "FALLIDO").length;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const enviados30d = logs.filter(
      (l) =>
        l.estatus === "ENVIADO" &&
        l.enviado_at &&
        new Date(l.enviado_at).getTime() >= cutoff
    ).length;
    const reglasActivas = reglas.filter((r) => r.activa).length;
    return { pendientes, fallidos, enviados30d, reglasActivas };
  }, [logs, reglas]);

  const filteredLogs = useMemo(() => {
    if (statusFilter === "TODOS") return logs;
    return logs.filter((l) => l.estatus === statusFilter);
  }, [logs, statusFilter]);

  const handleEvaluateNow = async () => {
    setEvaluating(true);
    try {
      const res = await fetch("/api/cron/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: false, dispatchWaba: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "No se pudo ejecutar la evaluación.");
        return;
      }
      const r = json.result as {
        evaluated: number;
        enqueued: number;
        sentWaba: number;
        failedWaba: number;
      };
      if (r.evaluated === 0) {
        toast.info("No hay vehículos ni citas nuevas pendientes de recordatorio hoy.");
      } else if (r.sentWaba > 0) {
        toast.success(
          `Se enviaron ${r.sentWaba} recordatorios automáticamente por Meta WABA.`
        );
      } else {
        toast.success(
          `Se generaron ${r.enqueued} recordatorios listos para enviar en 1 clic.`
        );
      }
      await loadData();
    } catch {
      toast.error("Error de red al evaluar recordatorios.");
    } finally {
      setEvaluating(false);
    }
  };

  const handleSendOne = async (log: RecordatorioLogRow) => {
    if (!empresa?.id) return;
    setSendingId(log.id);
    try {
      const matchedRule = reglas.find((r) => r.codigo === log.regla_codigo);
      const vehLabel = log.vehiculo
        ? `${log.vehiculo.marca} ${log.vehiculo.modelo}${
            log.vehiculo.anio ? ` ${log.vehiculo.anio}` : ""
          }`.trim()
        : "tu vehículo";

      const res = await fetch("/api/integrations/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_message",
          toPhone: log.telefono,
          text: log.mensaje,
          ...(matchedRule?.waba_template_name
            ? {
                templateName: matchedRule.waba_template_name,
                templateLang: matchedRule.waba_template_lang || "es_MX",
                bodyParams: [log.cliente?.nombre || "Cliente", vehLabel],
              }
            : {}),
        }),
      });
      const json = await res.json();

      if (res.ok && json.mode === "META_WABA_CLOUD") {
        await recordatoriosService.markLogStatus(empresa.id, log.id, "ENVIADO", {
          externalMessageId: json.messageId || null,
          citaId: log.cita_id,
        });
        toast.success("Recordatorio enviado vía Meta WhatsApp Cloud API.");
      } else if (res.ok && json.mode === "WA_ME_MANUAL" && json.waMeUrl) {
        window.open(json.waMeUrl, "_blank", "noopener,noreferrer");
        await recordatoriosService.markLogStatus(empresa.id, log.id, "ENVIADO", {
          citaId: log.cita_id,
        });
        toast.success("WhatsApp abierto y recordatorio marcado como enviado.");
      } else {
        const fallback = json.fallbackWaMeUrl || buildWaMeUrl(log.telefono, log.mensaje);
        if (fallback) {
          window.open(fallback, "_blank", "noopener,noreferrer");
          await recordatoriosService.markLogStatus(empresa.id, log.id, "ENVIADO", {
            citaId: log.cita_id,
          });
          toast.info("Meta WABA falló; se abrió WhatsApp manual como respaldo.");
        } else {
          await recordatoriosService.markLogStatus(empresa.id, log.id, "FALLIDO", {
            errorDetalle: json.error || "Teléfono inválido",
          });
          toast.error(json.error || "No se pudo enviar el recordatorio.");
        }
      }
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error enviando recordatorio.");
    } finally {
      setSendingId(null);
    }
  };

  const handleDiscard = async (log: RecordatorioLogRow) => {
    if (!empresa?.id) return;
    try {
      await recordatoriosService.markLogStatus(empresa.id, log.id, "DESCARTADO");
      toast.info("Recordatorio descartado.");
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error descartando.");
    }
  };

  const handleToggleRule = async (regla: RecordatorioReglaRow) => {
    if (!empresa?.id || !isAdmin) return;
    if (regla.id.startsWith("default-")) return;
    setSavingRuleId(regla.id);
    try {
      await recordatoriosService.updateRegla(empresa.id, regla.id, {
        activa: !regla.activa,
      });
      toast.success(
        `Regla "${regla.nombre}" ${!regla.activa ? "activada" : "pausada"}.`
      );
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error actualizando regla.");
    } finally {
      setSavingRuleId(null);
    }
  };

  const startEditRule = (regla: RecordatorioReglaRow) => {
    setEditingRuleId(regla.id);
    setDraftRule({
      dias_intervalo: regla.dias_intervalo,
      km_intervalo: regla.km_intervalo ? String(regla.km_intervalo) : "",
      plantilla_mensaje: regla.plantilla_mensaje,
      waba_template_name: regla.waba_template_name || "",
    });
  };

  const handleSaveRule = async (regla: RecordatorioReglaRow) => {
    if (!empresa?.id || !draftRule || !isAdmin) return;
    setSavingRuleId(regla.id);
    try {
      const kmParsed = Number(draftRule.km_intervalo.trim());
      const kmVal =
        draftRule.km_intervalo.trim() && Number.isFinite(kmParsed) && kmParsed > 0
          ? Math.max(100, Math.round(kmParsed))
          : null;
      await recordatoriosService.updateRegla(empresa.id, regla.id, {
        dias_intervalo: Math.max(1, Number(draftRule.dias_intervalo) || 1),
        km_intervalo: kmVal,
        plantilla_mensaje: draftRule.plantilla_mensaje.trim(),
        waba_template_name: draftRule.waba_template_name.trim() || null,
      });
      toast.success("Regla de recordatorio actualizada.");
      setEditingRuleId(null);
      setDraftRule(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error guardando regla.");
    } finally {
      setSavingRuleId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-500 gap-2">
        <Loader2 className="animate-spin" size={20} />
        <span>Cargando motor de recordatorios preventivos...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header + Action */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <BellRing className="text-amber-600" size={20} />
            <h2 className="text-lg font-bold text-slate-900">
              Recordatorios Preventivos Deterministas
            </h2>
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                waMode === "META_WABA_CLOUD"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-slate-100 text-slate-700 border border-slate-200"
              }`}
            >
              {waMode === "META_WABA_CLOUD"
                ? "Meta WABA Automático"
                : "Modo Starter (1-Clic wa.me)"}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Detecta automáticamente afinaciones (tiempo/km), alineación, trabajos diferidos y citas 24h sin duplicar envíos. Se ejecuta diario a las 9:00 AM o bajo demanda.
          </p>
        </div>
        <button
          onClick={handleEvaluateNow}
          disabled={evaluating}
          className="min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shrink-0 shadow-sm"
        >
          {evaluating ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
          Evaluar Recordatorios Ahora
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Por Enviar</span>
            <Clock size={15} className="text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.pendientes}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Enviados (30d)</span>
            <CheckCircle2 size={15} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.enviados30d}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Fallidos WABA</span>
            <AlertTriangle size={15} className="text-rose-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.fallidos}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Reglas Activas</span>
            <SlidersHorizontal size={15} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {stats.reglasActivas} / {reglas.length}
          </p>
        </div>
      </div>

      {/* Queue */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-bold text-slate-900">Cola de Recordatorios</h3>
          <div className="flex flex-wrap gap-1.5">
            {(["PENDIENTE", "ENVIADO", "FALLIDO", "DESCARTADO", "TODOS"] as StatusFilter[]).map(
              (st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    statusFilter === st
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            No hay recordatorios en estado <strong>{statusFilter}</strong>. Pulsa{" "}
            <strong>Evaluar Recordatorios Ahora</strong> para escanear tu historial.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLogs.map((log) => {
              const vehLabel = log.vehiculo
                ? `${log.vehiculo.marca} ${log.vehiculo.modelo}${
                    log.vehiculo.anio ? ` ${log.vehiculo.anio}` : ""
                  }${log.vehiculo.placas ? ` (${log.vehiculo.placas})` : ""}`
                : "Vehículo";
              const isActionable =
                log.estatus === "PENDIENTE" || log.estatus === "FALLIDO";

              return (
                <div
                  key={log.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {log.cliente?.nombre || "Cliente"}
                      </span>
                      <span className="text-xs text-slate-500">{vehLabel}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                        {log.regla_codigo}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                          log.estatus === "ENVIADO"
                            ? "bg-emerald-50 text-emerald-700"
                            : log.estatus === "FALLIDO"
                            ? "bg-rose-50 text-rose-700"
                            : log.estatus === "DESCARTADO"
                            ? "bg-slate-100 text-slate-500"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {log.estatus}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">
                      {log.mensaje}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                      <span>Tel: +{log.telefono}</span>
                      <span>Canal: {log.canal}</span>
                      {log.enviado_at && (
                        <span>
                          Enviado: {new Date(log.enviado_at).toLocaleString("es-MX")}
                        </span>
                      )}
                      {log.error_detalle && (
                        <span className="text-rose-600 font-medium">
                          Error: {log.error_detalle}
                        </span>
                      )}
                    </div>
                  </div>

                  {isActionable && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleSendOne(log)}
                        disabled={sendingId === log.id}
                        className="min-h-[48px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {sendingId === log.id ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : waMode === "META_WABA_CLOUD" ? (
                          <Send size={15} />
                        ) : (
                          <ExternalLink size={15} />
                        )}
                        {waMode === "META_WABA_CLOUD"
                          ? "Enviar WABA"
                          : "Enviar WhatsApp"}
                      </button>
                      <button
                        onClick={() => handleDiscard(log)}
                        title="Descartar recordatorio"
                        className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-500 flex items-center justify-center transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Deterministic Rules Configuration */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900">
              Reglas Deterministas del Taller
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Variables disponibles: {"{cliente}"}, {"{vehiculo}"}, {"{taller}"},{" "}
              {"{dias}"}, {"{km}"}, {"{concepto}"}, {"{fecha_cita}"}, {"{hora_cita}"}
            </p>
          </div>
          {!isAdmin && (
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <ShieldCheck size={14} /> Solo lectura (requiere Admin)
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {reglas.map((regla) => {
            const isEditing = editingRuleId === regla.id && draftRule !== null;
            return (
              <div key={regla.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {regla.nombre}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {regla.codigo}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cada <strong>{regla.dias_intervalo} días</strong>
                      {regla.km_intervalo
                        ? ` o ${regla.km_intervalo.toLocaleString("es-MX")} km`
                        : ""}
                      {regla.waba_template_name
                        ? ` · Plantilla WABA: ${regla.waba_template_name}`
                        : ""}
                    </p>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleToggleRule(regla)}
                        disabled={savingRuleId === regla.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                          regla.activa
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                            : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                        }`}
                      >
                        {regla.activa ? "Activa" : "Pausada"}
                      </button>
                      {!isEditing && (
                        <button
                          onClick={() => startEditRule(regla)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
                        >
                          Personalizar
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isEditing && draftRule ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Intervalo (días)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={draftRule.dias_intervalo}
                          onChange={(e) =>
                            setDraftRule({
                              ...draftRule,
                              dias_intervalo: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Intervalo (km, opcional)
                        </label>
                        <input
                          type="number"
                          min={0}
                          placeholder="Ej. 10000"
                          value={draftRule.km_intervalo}
                          onChange={(e) =>
                            setDraftRule({
                              ...draftRule,
                              km_intervalo: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Plantilla Meta WABA (opcional)
                        </label>
                        <input
                          type="text"
                          placeholder="recordatorio_afinacion"
                          value={draftRule.waba_template_name}
                          onChange={(e) =>
                            setDraftRule({
                              ...draftRule,
                              waba_template_name: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Mensaje de WhatsApp
                      </label>
                      <textarea
                        rows={3}
                        value={draftRule.plantilla_mensaje}
                        onChange={(e) =>
                          setDraftRule({
                            ...draftRule,
                            plantilla_mensaje: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => {
                          setEditingRuleId(null);
                          setDraftRule(null);
                        }}
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => handleSaveRule(regla)}
                        disabled={savingRuleId === regla.id}
                        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-60"
                      >
                        <Save size={14} /> Guardar Cambios
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                    {regla.plantilla_mensaje}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
