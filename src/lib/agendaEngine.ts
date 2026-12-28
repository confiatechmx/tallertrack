export interface AgendaSlotLike {
  id: string;
  fecha_cita: string;
  duracion_minutos: number;
  bahia_rampa?: string | null;
  estado: string;
}

export interface BayConflictResult {
  hasConflict: boolean;
  conflictingCitaId?: string;
}

/**
 * Checks whether a candidate appointment overlaps an existing active appointment
 * on the exact same bay/ramp.
 */
export function detectBayConflict(
  existingCitas: AgendaSlotLike[],
  candidate: {
    id?: string;
    fechaCitaIso: string;
    duracionMinutos: number;
    bahiaRampa?: string | null;
  }
): BayConflictResult {
  const bahia = String(candidate.bahiaRampa || "").trim().toLowerCase();
  if (!bahia) return { hasConflict: false };

  const candStart = new Date(candidate.fechaCitaIso).getTime();
  if (Number.isNaN(candStart)) return { hasConflict: false };
  const candEnd = candStart + Math.max(15, Number(candidate.duracionMinutos) || 60) * 60_000;

  for (const c of existingCitas || []) {
    if (candidate.id && c.id === candidate.id) continue;
    const estNorm = String(c.estado || "").trim().toLowerCase();
    if (estNorm === "cancelada" || estNorm === "no asistió" || estNorm === "no asistio") continue;
    const cBahia = String(c.bahia_rampa || "").trim().toLowerCase();
    if (cBahia !== bahia) continue;

    const start = new Date(c.fecha_cita).getTime();
    if (Number.isNaN(start)) continue;
    const end = start + Math.max(15, Number(c.duracion_minutos) || 60) * 60_000;

    if (candStart < end && candEnd > start) {
      return { hasConflict: true, conflictingCitaId: c.id };
    }
  }

  return { hasConflict: false };
}

/**
 * Determines whether an appointment should appear as "Por llegar" in Kanban Column 1.
 */
export function isPendingAppointmentForKanban(cita: {
  estado?: string | null;
  orden_servicio_id?: string | null;
}): boolean {
  if (cita.orden_servicio_id) return false;
  const estNorm = String(cita.estado || "").trim().toLowerCase();
  return estNorm === "programada" || estNorm === "pendiente" || estNorm === "confirmada";
}

/**
 * Determines whether a scheduled appointment is within the 24-hour WhatsApp reminder window
 * and has not been reminded yet.
 */
export function isEligibleFor24hReminder(
  cita: {
    fecha_cita: string;
    estado: string;
    recordatorio_24h_enviado_at?: string | null;
  },
  nowMs = Date.now()
): boolean {
  if (cita.recordatorio_24h_enviado_at) return false;
  const estNorm = String(cita.estado || "").trim().toLowerCase();
  if (estNorm !== "programada" && estNorm !== "pendiente" && estNorm !== "confirmada") {
    return false;
  }
  const target = new Date(cita.fecha_cita).getTime();
  if (Number.isNaN(target)) return false;
  const diffHours = (target - nowMs) / (60 * 60 * 1000);
  return diffHours > 0 && diffHours <= 26;
}

/**
 * Builds the 24h WhatsApp appointment reminder message.
 */
export function buildAppointmentReminderText(params: {
  tallerNombre: string;
  clienteNombre: string;
  vehiculoLabel?: string;
  fechaCitaIso: string;
  motivo: string;
  bahiaRampa?: string | null;
}): string {
  const dt = new Date(params.fechaCitaIso);
  const fechaStr = Number.isNaN(dt.getTime())
    ? params.fechaCitaIso
    : dt.toLocaleString("es-MX", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Mexico_City",
      });

  return (
    `Hola ${params.clienteNombre}, te recordamos tu cita en *${params.tallerNombre}*:\n` +
    `📅 Fecha y hora: ${fechaStr}\n` +
    (params.vehiculoLabel ? `🚗 Vehículo: ${params.vehiculoLabel}\n` : "") +
    `🔧 Servicio: ${params.motivo}\n` +
    (params.bahiaRampa ? `🏁 Bahía reservada: ${params.bahiaRampa}\n` : "") +
    `Responde *SÍ* para confirmar tu asistencia o avísanos si necesitas reagendar.`
  );
}
