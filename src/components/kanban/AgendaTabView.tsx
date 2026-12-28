"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  User,
  UserPlus,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { createClient } from "@/lib/supabase/client";
import { AgendaService, type CitaConRelaciones } from "@/services/agendaService";
import { InsumosKitsService, type KitConItems } from "@/services/insumosKitsService";
import { TenantEstacionesService } from "@/services/tenantEstacionesService";
import {
  buildAppointmentReminderText,
  detectBayConflict,
  isEligibleFor24hReminder,
  isPendingAppointmentForKanban,
} from "@/lib/agendaEngine";
import { getMexicoDateYmd, parseDateOnlyLocal } from "@/lib/dateMx";
import { DatePicker } from "@/components/ui/DatePicker";
import { Combobox } from "@/components/ui/Combobox";
import { CustomSelect } from "@/components/ui/Select";

interface AgendaTabViewProps {
  onOpenOrder: (orderId: string) => void;
  onDataChanged: () => void;
  externalOpenDrawerSignal?: number;
}

const TIME_SLOTS = Array.from({ length: 28 }, (_, idx) => {
  const totalMin = 7 * 60 + idx * 30; // 07:00 a 20:30 cada 30 min
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  const value = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const period = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  const label = `${String(h12).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${period}`;
  return { value, label, keywords: `${value} ${label} ${h12}` };
});

function addDaysYmd(baseYmd: string, days: number): string {
  const dt = parseDateOnlyLocal(baseYmd);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}

function formatDayHeading(ymd: string, todayYmd: string, tomorrowYmd: string): string {
  if (ymd === todayYmd) return "Hoy";
  if (ymd === tomorrowYmd) return "Mañana";
  const dt = parseDateOnlyLocal(ymd);
  return dt.toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

export function AgendaTabView({
  onOpenOrder,
  onDataChanged,
  externalOpenDrawerSignal = 0,
}: AgendaTabViewProps) {
  const { empresa, sucursalActiva } = useTenant();
  const todayYmd = useMemo(() => getMexicoDateYmd(), []);
  const tomorrowYmd = useMemo(() => addDaysYmd(todayYmd, 1), [todayYmd]);

  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [viewRange, setViewRange] = useState<"DAY" | "WEEK">("DAY");
  const [citas, setCitas] = useState<CitaConRelaciones[]>([]);
  const [bahias, setBahias] = useState<string[]>([]);
  const [clientes, setClientes] = useState<
    Array<{ id: string; nombre: string; telefono: string | null }>
  >([]);
  const [vehiculos, setVehiculos] = useState<
    Array<{
      id: string;
      cliente_id: string;
      marca: string;
      modelo: string;
      anio: number | null;
      placas: string | null;
    }>
  >([]);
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
  const [fechaForm, setFechaForm] = useState<string>(todayYmd);
  const [horaCita, setHoraCita] = useState("09:00");
  const [duracionMin, setDuracionMin] = useState("60");
  const [motivo, setMotivo] = useState("");
  const [kitId, setKitId] = useState("");
  const [notas, setNotas] = useState("");
  const [saving, setSaving] = useState(false);

  // Inline quick-create cliente (sin modales anidados)
  const [creatingQuickClient, setCreatingQuickClient] = useState(false);
  const [quickClientName, setQuickClientName] = useState("");
  const [quickClientPhone, setQuickClientPhone] = useState("");
  const [quickVehMarca, setQuickVehMarca] = useState("");
  const [quickVehModelo, setQuickVehModelo] = useState("");
  const [quickVehAnio, setQuickVehAnio] = useState("");
  const [quickVehPlacas, setQuickVehPlacas] = useState("");
  const [savingQuickClient, setSavingQuickClient] = useState(false);

  useEffect(() => {
    if (externalOpenDrawerSignal > 0) {
      setFechaForm(selectedDate);
      setDrawerOpen(true);
    }
  }, [externalOpenDrawerSignal, selectedDate]);

  const loadData = useCallback(async () => {
    if (!empresa?.id) return;
    setLoading(true);
    try {
      const startIso = `${selectedDate}T00:00:00-06:00`;
      const endYmd = viewRange === "WEEK" ? addDaysYmd(selectedDate, 6) : selectedDate;
      const endIso = `${endYmd}T23:59:59.999-06:00`;

      const supabase = createClient();
      const [citasRes, estRes, cliRes, vehRes, mecRes, kitsRes] = await Promise.all([
        AgendaService.listarCitasRango(
          empresa.id,
          startIso,
          endIso,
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
          .select("id, cliente_id, marca, modelo, anio, placas")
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
      const estNames = (estRes.data || []).map((e: { nombre: string }) => e.nombre);
      setBahias(estNames.length > 0 ? estNames : ["Rampa 1", "Rampa 2", "Servicio Rápido"]);
      setClientes((cliRes.data || []) as Array<{ id: string; nombre: string; telefono: string | null }>);
      setVehiculos(
        (vehRes.data || []) as Array<{
          id: string;
          cliente_id: string;
          marca: string;
          modelo: string;
          anio: number | null;
          placas: string | null;
        }>
      );
      setMecanicos((mecRes.data || []) as Array<{ id: string; nombre: string }>);
      setKits(kitsRes.data);
    } finally {
      setLoading(false);
    }
  }, [empresa?.id, sucursalActiva?.id, selectedDate, viewRange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const vehiculosDelCliente = useMemo(
    () => vehiculos.filter((v) => v.cliente_id === clienteId),
    [vehiculos, clienteId]
  );

  const candidateFechaIso = useMemo(() => {
    const safeDate = fechaForm || todayYmd;
    const safeTime = horaCita || "09:00";
    return `${safeDate}T${safeTime}:00-06:00`;
  }, [fechaForm, horaCita, todayYmd]);

  const bayConflict = useMemo(
    () =>
      detectBayConflict(citas, {
        fechaCitaIso: candidateFechaIso,
        duracionMinutos: Number(duracionMin) || 60,
        bahiaRampa,
      }),
    [citas, candidateFechaIso, duracionMin, bahiaRampa]
  );

  const handleSaveQuickClient = async () => {
    if (!empresa?.id || !quickClientName.trim()) {
      toast.error("Escribe el nombre del cliente nuevo.");
      return;
    }
    setSavingQuickClient(true);
    try {
      const supabase = createClient();
      const { data: newClient, error: cliErr } = await supabase
        .from("clientes")
        .insert({
          empresa_id: empresa.id,
          nombre: quickClientName.trim(),
          telefono: quickClientPhone.trim() || null,
        })
        .select("id, nombre, telefono")
        .single();

      if (cliErr || !newClient) {
        toast.error(cliErr?.message || "No se pudo crear el cliente.");
        return;
      }

      let createdVehId = "";
      if (
        quickVehMarca.trim() ||
        quickVehModelo.trim() ||
        quickVehAnio.trim() ||
        quickVehPlacas.trim()
      ) {
        const parsedAnio = quickVehAnio.trim() ? Number(quickVehAnio.trim()) : null;
        const validAnio =
          parsedAnio && Number.isFinite(parsedAnio) && parsedAnio >= 1950 && parsedAnio <= 2035
            ? parsedAnio
            : null;
        const { data: newVeh, error: vehErr } = await supabase
          .from("vehiculos")
          .insert({
            empresa_id: empresa.id,
            cliente_id: newClient.id,
            marca: quickVehMarca.trim() || "Por definir",
            modelo: quickVehModelo.trim() || "General",
            anio: validAnio,
            placas: quickVehPlacas.trim().toUpperCase() || null,
          })
          .select("id, cliente_id, marca, modelo, anio, placas")
          .single();

        if (!vehErr && newVeh) {
          createdVehId = newVeh.id;
          setVehiculos((prev) => [newVeh, ...prev]);
        }
      }

      setClientes((prev) =>
        [...prev, newClient].sort((a, b) => a.nombre.localeCompare(b.nombre))
      );
      setClienteId(newClient.id);
      setVehiculoId(createdVehId);
      setCreatingQuickClient(false);
      setQuickClientName("");
      setQuickClientPhone("");
      setQuickVehMarca("");
      setQuickVehModelo("");
      setQuickVehAnio("");
      setQuickVehPlacas("");
      toast.success(`Cliente "${newClient.nombre}" creado y seleccionado.`);
    } finally {
      setSavingQuickClient(false);
    }
  };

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

      toast.success("Cita agendada correctamente.");
      setDrawerOpen(false);
      setMotivo("");
      setNotas("");
      setKitId("");
      setVehiculoId("");
      await loadData();
      onDataChanged();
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
        toast.error(res.error || "No se pudo recibir el vehículo.");
        return;
      }
      toast.success(
        `Vehículo recibido: Orden #${1000 + Number(res.ordenFolio || 0)} enviada a En Inspección.`,
        res.ordenId
          ? {
              action: {
                label: "Abrir orden",
                onClick: () => onOpenOrder(res.ordenId!),
              },
            }
          : undefined
      );
      await loadData();
      onDataChanged();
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
      if (markRes.error) toast.error(markRes.error);
      await loadData();
    } catch {
      toast.error("No se pudo enviar el recordatorio.");
    }
  };

  const handleUpdateCitaStatus = async (
    cita: CitaConRelaciones,
    nuevoEstado: "Confirmada" | "Cancelada"
  ) => {
    if (!empresa?.id) return;
    const res = await AgendaService.actualizarEstadoCita(empresa.id, cita.id, nuevoEstado);
    if (!res.success) {
      toast.error(res.error || "No se pudo actualizar la cita.");
      return;
    }
    toast.success(nuevoEstado === "Confirmada" ? "Cita confirmada." : "Cita cancelada.");
    await loadData();
    onDataChanged();
  };

  const citasByDay = useMemo(() => {
    const groups = new Map<string, CitaConRelaciones[]>();
    for (const cita of citas) {
      const dayKey = getMexicoDateYmd(new Date(cita.fecha_cita));
      if (!groups.has(dayKey)) groups.set(dayKey, []);
      groups.get(dayKey)!.push(cita);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [citas]);

  const isQuickToday = viewRange === "DAY" && selectedDate === todayYmd;
  const isQuickTomorrow = viewRange === "DAY" && selectedDate === tomorrowYmd;
  const isQuickWeek = viewRange === "WEEK";

  return (
    <div className="flex-1 flex flex-col gap-4 pb-6">
      {/* Barra de fecha simple con identidad TallerTrack */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setSelectedDate(todayYmd);
                setViewRange("DAY");
              }}
              className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition-all cursor-pointer ${
                isQuickToday
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(tomorrowYmd);
                setViewRange("DAY");
              }}
              className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition-all cursor-pointer ${
                isQuickTomorrow
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Mañana
            </button>
            <button
              type="button"
              onClick={() => setViewRange("WEEK")}
              className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition-all cursor-pointer ${
                isQuickWeek
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Próximos 7 días
            </button>
          </div>

          <DatePicker
            value={selectedDate}
            onChange={(val) => {
              if (val) {
                setSelectedDate(val);
                setViewRange("DAY");
              }
            }}
            clearable={false}
            variant="compact"
            triggerClassName="min-h-[38px] border-slate-300 text-xs font-bold"
            ariaLabel="Fecha de agenda"
          />

          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-50 cursor-pointer"
            title="Actualizar citas"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setFechaForm(selectedDate);
            setDrawerOpen(true);
          }}
          className="min-h-[40px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <Plus size={15} />
          Agendar Cita
        </button>
      </div>

      {/* Lista cronológica limpia */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-600" />
          Cargando citas...
        </div>
      ) : citasByDay.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <Calendar className="h-8 w-8 text-slate-300 mx-auto" />
          <div>
            <p className="text-sm font-bold text-slate-800">
              No hay citas agendadas para este periodo
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Las citas agendadas para hoy también aparecen automáticamente en la primera columna del Tablero.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFechaForm(selectedDate);
              setDrawerOpen(true);
            }}
            className="min-h-[42px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            Agendar primera cita
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {citasByDay.map(([dayYmd, dayCitas]) => (
            <div
              key={dayYmd}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
            >
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 capitalize">
                  {formatDayHeading(dayYmd, todayYmd, tomorrowYmd)}
                  <span className="ml-2 font-mono font-semibold text-slate-400 normal-case">
                    ({dayYmd})
                  </span>
                </span>
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                  {dayCitas.length} {dayCitas.length === 1 ? "cita" : "citas"}
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {dayCitas.map((cita) => {
                  const dt = new Date(cita.fecha_cita);
                  const horaStr = Number.isNaN(dt.getTime())
                    ? "—"
                    : dt.toLocaleTimeString("es-MX", {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "America/Mexico_City",
                      });
                  const isPending = isPendingAppointmentForKanban(cita);
                  const eligible24h = isEligibleFor24hReminder(cita);

                  return (
                    <div
                      key={cita.id}
                      className="p-3.5 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                    >
                      {/* Izquierda: Hora + Info principal */}
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="shrink-0 w-20 rounded-lg bg-slate-100 border border-slate-200 px-2 py-1.5 text-center">
                          <div className="text-xs font-mono font-black text-slate-900">
                            {horaStr}
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium">
                            {cita.duracion_minutos || 60} min
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                              <User size={13} className="text-slate-400 shrink-0" />
                              {cita.cliente?.nombre || "Cliente"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                cita.estado === "Check-in"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : cita.estado === "Confirmada"
                                  ? "bg-blue-100 text-blue-800"
                                  : cita.estado === "Cancelada"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {cita.estado}
                            </span>
                            {cita.bahia_rampa && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                                <Layers size={10} className="text-slate-500" />
                                {cita.bahia_rampa}
                              </span>
                            )}
                            {cita.mecanico?.nombre && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Wrench size={11} />
                                {cita.mecanico.nombre}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <Car size={12} className="text-slate-400" />
                              {cita.vehiculo
                                ? `${cita.vehiculo.marca} ${cita.vehiculo.modelo}${
                                    cita.vehiculo.placas ? ` · ${cita.vehiculo.placas}` : ""
                                  }`
                                : "Vehículo por confirmar"}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="font-medium text-slate-800">{cita.motivo}</span>
                            {cita.kit?.nombre && (
                              <span className="inline-flex items-center gap-1 rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                Kit: {cita.kit.nombre}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Derecha: Acciones concretas */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {cita.orden_servicio_id ? (
                          <button
                            type="button"
                            onClick={() => onOpenOrder(cita.orden_servicio_id!)}
                            className="min-h-[40px] px-3.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 size={14} />
                            En Tablero · Abrir Orden
                            <ExternalLink size={12} />
                          </button>
                        ) : isPending ? (
                          <>
                            <button
                              type="button"
                              disabled={checkingInId === cita.id}
                              onClick={() => void handleCheckIn(cita)}
                              className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                            >
                              {checkingInId === cita.id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Play size={13} />
                              )}
                              Recibir vehículo
                            </button>

                            {cita.estado === "Programada" && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateCitaStatus(cita, "Confirmada")}
                                className="min-h-[40px] px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer"
                              >
                                Confirmar
                              </button>
                            )}

                            {(eligible24h || cita.cliente?.telefono) && (
                              <button
                                type="button"
                                onClick={() => void handleSendReminder24h(cita)}
                                title={
                                  cita.recordatorio_24h_enviado_at
                                    ? "Recordatorio ya enviado (clic para reenviar)"
                                    : "Enviar recordatorio WhatsApp"
                                }
                                className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                                  cita.recordatorio_24h_enviado_at
                                    ? "bg-slate-50 text-slate-500 border-slate-200"
                                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                <MessageCircle size={14} />
                                {cita.recordatorio_24h_enviado_at ? "Recordado" : "WhatsApp"}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleUpdateCitaStatus(cita, "Cancelada")}
                              className="min-h-[40px] px-2.5 rounded-lg bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-700 border border-slate-200 text-xs font-bold cursor-pointer"
                              title="Cancelar cita"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <span className="text-xs font-semibold text-slate-400 px-2">
                            {cita.estado}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-over Drawer: Agendar Cita */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-[1px]">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">Agendar Nueva Cita</h2>
                <p className="text-xs text-slate-500">
                  Aparecerá automáticamente en el Tablero el día de la cita
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateCita}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {/* Cliente: Combobox buscable + alta rápida inline */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    Cliente *
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreatingQuickClient((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    <UserPlus size={12} />
                    {creatingQuickClient ? "Cancelar alta rápida" : "+ Nuevo cliente"}
                  </button>
                </div>

                {!creatingQuickClient ? (
                  <Combobox
                    value={clienteId}
                    onChange={(val) => {
                      setClienteId(val);
                      setVehiculoId("");
                    }}
                    options={clientes.map((c) => ({
                      value: c.id,
                      label: c.nombre,
                      description: c.telefono || undefined,
                      keywords: `${c.nombre} ${c.telefono || ""}`,
                    }))}
                    placeholder="Buscar cliente por nombre o teléfono..."
                    searchPlaceholder="Escribe nombre o teléfono..."
                    emptyMessage="No se encontró el cliente"
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                    actionFooter={
                      <button
                        type="button"
                        onClick={() => setCreatingQuickClient(true)}
                        className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <UserPlus size={13} />
                        Crear cliente nuevo
                      </button>
                    }
                  />
                ) : (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <UserPlus size={14} className="text-blue-600" />
                      Alta rápida de cliente nuevo
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={quickClientName}
                        onChange={(e) => setQuickClientName(e.target.value)}
                        placeholder="Nombre completo *"
                        className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                      />
                      <input
                        type="tel"
                        value={quickClientPhone}
                        onChange={(e) => setQuickClientPhone(e.target.value)}
                        placeholder="Teléfono / WhatsApp"
                        className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={quickVehMarca}
                        onChange={(e) => setQuickVehMarca(e.target.value)}
                        placeholder="Marca (opc.)"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        value={quickVehModelo}
                        onChange={(e) => setQuickVehModelo(e.target.value)}
                        placeholder="Modelo (opc.)"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      />
                      <input
                        type="number"
                        min={1950}
                        max={2035}
                        value={quickVehAnio}
                        onChange={(e) => setQuickVehAnio(e.target.value)}
                        placeholder="Año (opc.)"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono placeholder:font-sans"
                      />
                      <input
                        type="text"
                        value={quickVehPlacas}
                        onChange={(e) => setQuickVehPlacas(e.target.value)}
                        placeholder="Placas (opc.)"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs uppercase font-mono placeholder:normal-case placeholder:font-sans"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCreatingQuickClient(false)}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={savingQuickClient}
                        onClick={() => void handleSaveQuickClient()}
                        className="min-h-[36px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {savingQuickClient && <Loader2 size={13} className="animate-spin" />}
                        Guardar y seleccionar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Vehículo (oculto mientras se captura cliente nuevo para no mostrar autos de otro cliente) */}
              {!creatingQuickClient && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Vehículo (opcional)
                  </label>
                  <CustomSelect
                    value={vehiculoId}
                    onChange={setVehiculoId}
                    disabled={!clienteId}
                    options={[
                      { value: "", label: "Por confirmar al llegar" },
                      ...vehiculosDelCliente.map((v) => ({
                        value: v.id,
                        label: `${v.marca} ${v.modelo}${v.anio ? ` ${v.anio}` : ""}${
                          v.placas ? ` · ${v.placas}` : ""
                        }`,
                      })),
                    ]}
                    placeholder="Por confirmar al llegar"
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                  />
                </div>
              )}

              {/* Fecha, Hora y Duración con identidad TallerTrack */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Fecha *
                  </label>
                  <DatePicker
                    value={fechaForm}
                    onChange={(val) => {
                      if (val) setFechaForm(val);
                    }}
                    clearable={false}
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                    ariaLabel="Fecha de la cita"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hora *
                  </label>
                  <Combobox
                    value={horaCita}
                    onChange={setHoraCita}
                    options={TIME_SLOTS}
                    placeholder="Hora..."
                    searchPlaceholder="Ej. 9:30 o 14:00..."
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full font-mono"
                    ariaLabel="Hora de la cita"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Duración
                  </label>
                  <CustomSelect
                    value={duracionMin}
                    onChange={setDuracionMin}
                    options={[
                      { value: "30", label: "30 min" },
                      { value: "60", label: "1 hora" },
                      { value: "90", label: "1.5 hrs" },
                      { value: "120", label: "2 hrs" },
                      { value: "180", label: "3 hrs" },
                    ]}
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                  />
                </div>
              </div>

              {/* Motivo */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Motivo / Servicio solicitado *
                </label>
                <input
                  type="text"
                  required
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej. Afinación mayor, cambio de balatas, alineación y balanceo"
                  className="w-full min-h-[48px] rounded-xl border border-zinc-200 px-3.5 text-sm text-zinc-900 shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {/* Bahía (opcional) y Técnico (opcional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Bahía / Rampa (opcional)
                  </label>
                  <CustomSelect
                    value={bahiaRampa}
                    onChange={setBahiaRampa}
                    options={[
                      { value: "", label: "Sin asignar (al llegar)" },
                      ...bahias.map((b) => ({ value: b, label: b })),
                    ]}
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Técnico (opcional)
                  </label>
                  <CustomSelect
                    value={mecanicoId}
                    onChange={setMecanicoId}
                    options={[
                      { value: "", label: "Por asignar" },
                      ...mecanicos.map((m) => ({ value: m.id, label: m.nombre })),
                    ]}
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                  />
                </div>
              </div>

              {bayConflict.hasConflict && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Empalme detectado:</strong> Ya existe otra cita en{" "}
                    <strong>{bahiaRampa}</strong> a esa hora. Puedes dejar la bahía sin asignar,
                    elegir otra u continuar si es sobre-cupo autorizado.
                  </span>
                </div>
              )}

              {/* Kit de servicio: solo mostrar si el taller tiene kits configurados */}
              {kits.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Paquete / Kit de Servicio (opcional)
                  </label>
                  <CustomSelect
                    value={kitId}
                    onChange={setKitId}
                    options={[
                      { value: "", label: "Ninguno" },
                      ...kits.map((k) => ({
                        value: k.id,
                        label: k.nombre,
                        description: k.precio_paquete_sugerido
                          ? `$${Number(k.precio_paquete_sugerido).toLocaleString("es-MX")}`
                          : undefined,
                      })),
                    ]}
                    variant="touch"
                    className="w-full"
                    triggerClassName="w-full"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Si eliges un paquete, sus servicios y refacciones se cargan automáticamente a la orden al recibir el vehículo.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Notas internas
                </label>
                <textarea
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Indicaciones especiales del cliente..."
                  className="w-full rounded-xl border border-zinc-200 p-3 text-sm text-zinc-900 shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                  Guardar Cita
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
