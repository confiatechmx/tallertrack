"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  User,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { createClient } from "@/lib/supabase/client";
import {
  AgendaService,
  type CitaConRelaciones,
} from "@/services/agendaService";
import {
  InsumosKitsService,
  type KitConItems,
} from "@/services/insumosKitsService";
import { TenantEstacionesService } from "@/services/tenantEstacionesService";
import {
  buildAppointmentReminderText,
  detectBayConflict,
  isEligibleFor24hReminder,
} from "@/lib/agendaEngine";

function toLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function AgendaPage() {
  const router = useRouter();
  const { empresa, sucursalActiva } = useTenant();
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalYmd(new Date()));
  const [viewRange, setViewRange] = useState<"DAY" | "WEEK">("DAY");
  const [citas, setCitas] = useState<CitaConRelaciones[]>([]);
  const [bahias, setBahias] = useState<string[]>([]);
  const [clientes, setClientes] = useState<Array<{ id: string; nombre: string; telefono: string | null }>>([]);
  const [vehiculos, setVehiculos] = useState<Array<{ id: string; cliente_id: string; marca: string; modelo: string; placas: string | null }>>([]);
  const [mecanicos, setMecanicos] = useState<Array<{ id: string; nombre: string }>>([]);
  const [kits, setKits] = useState<KitConItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);

  // Slide-over Drawer: Nueva Cita
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [clienteId, setClienteId] = useState("");
  const [vehiculoId, setVehiculoId] = useState("");
  const [mecanicoId, setMecanicoId] = useState("");
  const [bahiaRampa, setBahiaRampa] = useState("");
  const [horaCita, setHoraCita] = useState("09:00");
  const [duracionMin, setDuracionMin] = useState("60");
  const [motivo, setMotivo] = useState("");
  const [kitId, setKitId] = useState("");
  const [notas, setNotas] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    if (!empresa?.id) return;
    setLoading(true);
    try {
      const [y, m, d] = selectedDate.split("-").map(Number);
      const start = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
      const end = new Date(y, (m || 1) - 1, (d || 1) + (viewRange === "WEEK" ? 6 : 0), 23, 59, 59, 999);

      const supabase = createClient();
      const [citasRes, estRes, cliRes, vehRes, mecRes, kitsRes] = await Promise.all([
        AgendaService.listarCitasRango(
          empresa.id,
          start.toISOString(),
          end.toISOString(),
          sucursalActiva?.id || null
        ),
        TenantEstacionesService.obtenerEstaciones(empresa.id),
        supabase
          .from("clientes")
          .select("id, nombre, telefono")
          .eq("empresa_id", empresa.id)
          .order("nombre", { ascending: true })
          .limit(300),
        supabase
          .from("vehiculos")
          .select("id, cliente_id, marca, modelo, placas")
          .eq("empresa_id", empresa.id)
          .order("marca", { ascending: true })
          .limit(500),
        supabase
          .from("empleados")
          .select("id, nombre")
          .eq("empresa_id", empresa.id)
          .eq("activo", true)
          .order("nombre", { ascending: true }),
        InsumosKitsService.listarKits(empresa.id),
      ]);

      if (citasRes.error) toast.error(citasRes.error);
      setCitas(citasRes.data);
      const estNames = (estRes.data || []).map((e: any) => e.nombre);
      setBahias(estNames.length > 0 ? estNames : ["Rampa 1", "Rampa 2", "Servicio Rápido"]);
      setClientes((cliRes.data || []) as any);
      setVehiculos((vehRes.data || []) as any);
      setMecanicos((mecRes.data || []) as any);
      setKits(kitsRes.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [empresa?.id, sucursalActiva?.id, selectedDate, viewRange]);

  const vehiculosDelCliente = useMemo(
    () => vehiculos.filter((v) => v.cliente_id === clienteId),
    [vehiculos, clienteId]
  );

  const candidateFechaIso = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const [hh, mm] = (horaCita || "09:00").split(":").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0).toISOString();
  }, [selectedDate, horaCita]);

  const bayConflict = useMemo(
    () =>
      detectBayConflict(citas, {
        fechaCitaIso: candidateFechaIso,
        duracionMinutos: Number(duracionMin) || 60,
        bahiaRampa,
      }),
    [citas, candidateFechaIso, duracionMin, bahiaRampa]
  );

  const handleCreateCita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresa?.id || !clienteId || !motivo.trim()) {
      toast.error("Selecciona cliente y motivo de la cita.");
      return;
    }

    setSaving(true);
    try {
      const res = await AgendaService.crearCita({
        empresaId: empresa.id,
        sucursalId: sucursalActiva?.id || null,
        clienteId,
        vehiculoId: vehiculoId || null,
        mecanicoId: mecanicoId || null,
        bahiaRampa: bahiaRampa || null,
        fechaCitaIso: candidateFechaIso,
        duracionMinutos: Number(duracionMin) || 60,
        motivo: motivo.trim(),
        kitServicioId: kitId || null,
        notas: notas.trim() || null,
      });

      if (res.error) {
        toast.error(res.error);
        return;
      }

      toast.success("Cita agendada en el tablero de bahías.");
      setDrawerOpen(false);
      setMotivo("");
      setNotas("");
      setKitId("");
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleCheckIn = async (cita: CitaConRelaciones) => {
    if (!empresa?.id || checkingInId) return;
    setCheckingInId(cita.id);
    try {
      const kitFull = cita.kit_servicio_id
        ? kits.find((k) => k.id === cita.kit_servicio_id) || null
        : null;
      const res = await AgendaService.checkInCitaAOrden({
        empresaId: empresa.id,
        sucursalId: sucursalActiva?.id || null,
        cita,
        kitCompleto: kitFull,
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo hacer check-in.");
        return;
      }
      toast.success(
        `Check-in listo: Orden #${1000 + Number(res.ordenFolio || 0)} creada en Kanban.`
      );
      await loadData();
    } finally {
      setCheckingInId(null);
    }
  };

  const handleSendReminder24h = async (cita: CitaConRelaciones) => {
    if (!empresa?.id) return;
    const phone = cita.cliente?.telefono;
    if (!phone) {
      toast.info("Este cliente no tiene teléfono registrado.");
      return;
    }
    const text = buildAppointmentReminderText({
      tallerNombre: empresa.nombre_comercial || "TallerTrack",
      clienteNombre: cita.cliente?.nombre || "Cliente",
      vehiculoLabel: cita.vehiculo
        ? `${cita.vehiculo.marca} ${cita.vehiculo.modelo} (${cita.vehiculo.placas || "S/P"})`
        : undefined,
      fechaCitaIso: cita.fecha_cita,
      motivo: cita.motivo,
      bahiaRampa: cita.bahia_rampa,
    });

    try {
      const res = await fetch("/api/integrations/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_message", toPhone: phone, text }),
      });
      const json = await res.json();
      if (res.status === 403) {
        toast.error(json.error || "No tienes permiso o tu cuenta está en modo Solo Lectura.");
        return;
      }
      if (res.ok && json.ok && json.mode === "META_WABA_CLOUD") {
        toast.success("Recordatorio 24h enviado vía WhatsApp Cloud API.");
      } else if (res.ok && json.waMeUrl) {
        window.open(json.waMeUrl, "_blank", "noopener,noreferrer");
        toast.success("WhatsApp abierto para enviar recordatorio 24h.");
      } else if (json.fallbackWaMeUrl) {
        window.open(json.fallbackWaMeUrl, "_blank", "noopener,noreferrer");
        toast.info("Meta WABA falló; se abrió WhatsApp manual como respaldo.");
      } else {
        toast.error(json.error || "No se pudo enviar el recordatorio.");
        return;
      }
      const markRes = await AgendaService.marcarRecordatorioEnviado(empresa.id, cita.id);
      if (markRes.error) {
        toast.error(markRes.error);
      }
      await loadData();
    } catch {
      toast.error("No se pudo enviar el recordatorio.");
    }
  };

  const handleUpdateCitaStatus = async (cita: CitaConRelaciones, nuevoEstado: "Confirmada" | "Cancelada") => {
    if (!empresa?.id) return;
    const res = await AgendaService.actualizarEstadoCita(empresa.id, cita.id, nuevoEstado);
    if (!res.success) {
      toast.error(res.error || "No se pudo actualizar la cita.");
      return;
    }
    toast.success(nuevoEstado === "Confirmada" ? "Cita confirmada." : "Cita cancelada.");
    await loadData();
  };

  const groupedByBahia = useMemo(() => {
    const map = new Map<string, CitaConRelaciones[]>();
    for (const b of bahias) map.set(b, []);
    map.set("Sin bahía asignada", []);

    for (const c of citas) {
      const key = c.bahia_rampa && map.has(c.bahia_rampa) ? c.bahia_rampa : "Sin bahía asignada";
      map.get(key)!.push(c);
    }
    return Array.from(map.entries()).filter(
      ([name, list]) => name !== "Sin bahía asignada" || list.length > 0
    );
  }, [bahias, citas]);

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center shrink-0">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Agenda de Citas & Planeación de Bahías
            </h1>
            <p className="text-xs text-slate-500">
              Reserva rampas sin empalmes, envía recordatorios WhatsApp 24h y haz Check-in en 1 clic directo al Kanban
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewRange("DAY")}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                viewRange === "DAY" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              Día
            </button>
            <button
              type="button"
              onClick={() => setViewRange("WEEK")}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                viewRange === "WEEK" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              7 Días
            </button>
          </div>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono font-bold text-slate-800"
          />

          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Recargar agenda"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setBahiaRampa(bahias[0] || "");
              setDrawerOpen(true);
            }}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 text-xs sm:text-sm font-bold text-white cursor-pointer active:scale-95"
          >
            <Plus className="h-4 w-4" /> Nueva Cita
          </button>
        </div>
      </div>

      {/* Grid de Bahías / Rampas */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">Cargando agenda de bahías...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {groupedByBahia.map(([bahiaName, list]) => (
            <div
              key={bahiaName}
              className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden flex flex-col"
            >
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-blue-600" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    {bahiaName}
                  </h2>
                </div>
                <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {list.length} cita(s)
                </span>
              </div>

              <div className="p-3 space-y-3 flex-1">
                {list.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Bahía libre en este periodo.
                  </p>
                ) : (
                  list.map((c) => {
                    const dt = new Date(c.fecha_cita);
                    const timeStr = dt.toLocaleTimeString("es-MX", {
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    const dayStr = dt.toLocaleDateString("es-MX", {
                      weekday: "short",
                      day: "2-digit",
                      month: "short",
                    });
                    const reminderDue = isEligibleFor24hReminder(c);

                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl border p-3.5 space-y-2.5 ${
                          c.estado === "Check-in"
                            ? "border-emerald-200 bg-emerald-50/40"
                            : c.estado === "Cancelada"
                              ? "border-slate-200 bg-slate-50 opacity-60"
                              : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-blue-700">
                            <Clock className="h-3.5 w-3.5" />
                            <span>
                              {viewRange === "WEEK" ? `${dayStr} · ` : ""}
                              {timeStr} ({c.duracion_minutos}m)
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              c.estado === "Check-in"
                                ? "bg-emerald-100 text-emerald-800"
                                : c.estado === "Cancelada"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {c.estado}
                          </span>
                        </div>

                        <div className="space-y-1 text-xs">
                          <p className="font-bold text-slate-900 flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            {c.cliente?.nombre || "Cliente"}
                          </p>
                          {c.vehiculo && (
                            <p className="text-slate-600 flex items-center gap-1.5">
                              <Car className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              {c.vehiculo.marca} {c.vehiculo.modelo} ({c.vehiculo.placas || "S/P"})
                            </p>
                          )}
                          <p className="text-slate-700 font-medium">{c.motivo}</p>
                          {c.kit?.nombre && (
                            <span className="inline-flex items-center gap-1 rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                              <Layers className="h-3 w-3" /> Kit: {c.kit.nombre}
                            </span>
                          )}
                        </div>

                        {c.estado !== "Cancelada" && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                            {!c.orden_servicio_id ? (
                              <button
                                type="button"
                                disabled={checkingInId === c.id}
                                onClick={() => void handleCheckIn(c)}
                                className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 text-xs font-bold text-white disabled:opacity-50 cursor-pointer active:scale-95"
                              >
                                {checkingInId === c.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Play className="h-3.5 w-3.5" />
                                )}
                                Check-in → Kanban
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => router.push(`/tablero?ordenId=${c.orden_servicio_id}`)}
                                className="min-h-[48px] lg:min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 text-xs font-bold text-emerald-800 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Ver en Tablero
                              </button>
                            )}

                            {c.cliente?.telefono && (
                              <button
                                type="button"
                                onClick={() => void handleSendReminder24h(c)}
                                className={`min-h-[40px] inline-flex items-center gap-1 rounded-lg border px-2.5 text-xs font-bold cursor-pointer ${
                                  c.recordatorio_24h_enviado_at
                                    ? "border-slate-200 bg-slate-50 text-slate-500"
                                    : reminderDue
                                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                }`}
                                title="Enviar recordatorio WhatsApp"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {c.recordatorio_24h_enviado_at ? "Recordado ✓" : "WA 24h"}
                              </button>
                            )}

                            {!c.orden_servicio_id && c.estado !== "Confirmada" && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateCitaStatus(c, "Confirmada")}
                                className="min-h-[40px] inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 text-xs font-bold text-blue-700 cursor-pointer"
                                title="Confirmar asistencia"
                              >
                                Confirmar
                              </button>
                            )}

                            {!c.orden_servicio_id && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateCitaStatus(c, "Cancelada")}
                                className="min-h-[40px] inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 text-xs font-bold text-rose-700 cursor-pointer"
                                title="Cancelar cita"
                              >
                                Cancelar
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-over Drawer: Agendar Nueva Cita */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setDrawerOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateCita}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Agendar Nueva Cita</h3>
                <p className="text-xs text-slate-500">Fecha seleccionada: {selectedDate}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Cliente *
                </label>
                <select
                  required
                  value={clienteId}
                  onChange={(e) => {
                    setClienteId(e.target.value);
                    const firstVeh = vehiculos.find((v) => v.cliente_id === e.target.value);
                    setVehiculoId(firstVeh?.id || "");
                  }}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="">Seleccionar cliente...</option>
                  {clientes.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.nombre} {cl.telefono ? `(${cl.telefono})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {clienteId && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Vehículo
                  </label>
                  <select
                    value={vehiculoId}
                    onChange={(e) => setVehiculoId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="">Sin vehículo asignado</option>
                    {vehiculosDelCliente.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.marca} {v.modelo} ({v.placas || "S/P"})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Hora de Cita *
                  </label>
                  <input
                    type="time"
                    required
                    value={horaCita}
                    onChange={(e) => setHoraCita(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Duración (min)
                  </label>
                  <select
                    value={duracionMin}
                    onChange={(e) => setDuracionMin(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono"
                  >
                    <option value="30">30 min</option>
                    <option value="60">60 min (1h)</option>
                    <option value="90">90 min (1.5h)</option>
                    <option value="120">120 min (2h)</option>
                    <option value="180">180 min (3h)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Bahía / Rampa
                  </label>
                  <select
                    value={bahiaRampa}
                    onChange={(e) => setBahiaRampa(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="">Sin bahía</option>
                    {bahias.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Mecánico (Opcional)
                  </label>
                  <select
                    value={mecanicoId}
                    onChange={(e) => setMecanicoId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="">Por asignar</option>
                    {mecanicos.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {bayConflict.hasConflict && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Aviso: ya existe otra cita en <strong>{bahiaRampa}</strong> que se empalma con este horario. Puedes elegir otra bahía u horario.
                  </span>
                </div>
              )}

              {kits.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Pre-cargar Kit de Servicio al Check-in (Opcional)
                  </label>
                  <select
                    value={kitId}
                    onChange={(e) => {
                      setKitId(e.target.value);
                      const found = kits.find((k) => k.id === e.target.value);
                      if (found && !motivo.trim()) setMotivo(found.nombre);
                    }}
                    className="h-11 w-full rounded-xl border border-indigo-200 bg-white px-3 text-xs font-medium"
                  >
                    <option value="">Sin kit preseleccionado</option>
                    {kits.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Motivo / Trabajo Solicitado *
                </label>
                <input
                  type="text"
                  required
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej. Afinación Mayor + Alineación y Balanceo"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Notas (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. Cliente espera en sala, traerá sus propias balatas..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-12 flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
                Guardar Cita
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
