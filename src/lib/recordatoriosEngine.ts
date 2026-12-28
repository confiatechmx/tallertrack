/**
 * Motor Determinista de Recordatorios Preventivos (Bloque 3B.6)
 * Sin costos de LLM ni heurísticas opacas: evalúa reglas exactas de Tiempo,
 * Kilometraje estimado/actual, Trabajos Diferidos y Citas 24h con deduplicación estricta.
 */

import { sanitizeMxWhatsAppPhone } from "./whatsappDual";

export type TipoReglaRecordatorio =
  | "TIEMPO_SERVICIO"
  | "KM_ESTIMADO"
  | "TRABAJO_DIFERIDO"
  | "CITA_24H";

export interface ReglaRecordatorioConfig {
  id?: string;
  codigo: string;
  nombre: string;
  tipo: TipoReglaRecordatorio;
  dias_intervalo: number;
  km_intervalo: number | null;
  palabras_clave: string[];
  plantilla_mensaje: string;
  waba_template_name: string | null;
  waba_template_lang: string;
  activa: boolean;
}

export interface OrdenHistorialRecordatorio {
  id: string;
  cliente_id: string;
  cliente_nombre: string;
  cliente_telefono: string | null;
  vehiculo_id: string;
  vehiculo_label: string;
  vehiculo_km_actual: number | null;
  orden_km_ingreso: number | null;
  fecha_cierre: string; // ISO
  conceptos_texto: string;
}

export interface TrabajoDiferidoRecordatorio {
  id: string;
  cliente_id: string;
  cliente_nombre: string;
  cliente_telefono: string | null;
  vehiculo_id: string | null;
  vehiculo_label: string;
  orden_origen_id: string | null;
  concepto: string;
  fecha_recordatorio: string | null; // YYYY-MM-DD o ISO
  created_at: string;
  resuelto: boolean | null;
}

export interface CitaRecordatorioInput {
  id: string;
  cliente_id: string;
  cliente_nombre: string;
  cliente_telefono: string | null;
  vehiculo_id: string | null;
  vehiculo_label: string;
  fecha_hora: string; // ISO
  motivo: string;
  estatus: string;
  recordatorio_24h_enviado_at: string | null;
}

export interface CandidatoRecordatorio {
  regla_id: string | null;
  regla_codigo: string;
  regla_nombre: string;
  cliente_id: string;
  vehiculo_id: string | null;
  orden_origen_id: string | null;
  cita_id: string | null;
  trabajo_diferido_id: string | null;
  dedup_key: string;
  telefono: string;
  mensaje: string;
  waba_template_name: string | null;
  waba_template_lang: string;
  waba_body_params: string[];
  motivo_disparo: string;
}

export const DEFAULT_REMINDER_RULES: Omit<ReglaRecordatorioConfig, "id">[] = [
  {
    codigo: "AFINACION_ACEITE",
    nombre: "Cambio de Aceite / Afinación (6 meses o 10,000 km)",
    tipo: "TIEMPO_SERVICIO",
    dias_intervalo: 180,
    km_intervalo: 10000,
    palabras_clave: [
      "aceite",
      "afinacion",
      "afinación",
      "servicio mayor",
      "servicio menor",
      "mantenimiento",
    ],
    plantilla_mensaje:
      "Hola {cliente}, te saludamos de {taller}. Ya pasaron {dias} días desde el último servicio de aceite/afinación de tu {vehiculo}. ¿Te gustaría agendar tu mantenimiento preventivo para cuidar tu motor?",
    waba_template_name: null,
    waba_template_lang: "es_MX",
    activa: true,
  },
  {
    codigo: "ALINEACION_BALANCEO",
    nombre: "Alineación, Balanceo y Rotación (6 meses o 10,000 km)",
    tipo: "TIEMPO_SERVICIO",
    dias_intervalo: 180,
    km_intervalo: 10000,
    palabras_clave: [
      "alineacion",
      "alineación",
      "balanceo",
      "llanta",
      "rotacion",
      "rotación",
    ],
    plantilla_mensaje:
      "Hola {cliente}, en {taller} cuidamos tus llantas. Tu {vehiculo} cumple {dias} días desde su última alineación/balanceo. Agenda una revisión rápida para prolongar su vida útil.",
    waba_template_name: null,
    waba_template_lang: "es_MX",
    activa: true,
  },
  {
    codigo: "TRABAJO_DIFERIDO",
    nombre: "Seguimiento a Trabajos Diferidos / Cotizaciones Pendientes (15 días)",
    tipo: "TRABAJO_DIFERIDO",
    dias_intervalo: 15,
    km_intervalo: null,
    palabras_clave: [],
    plantilla_mensaje:
      "Hola {cliente}, te escribimos de {taller} para dar seguimiento al trabajo pendiente que detectamos en tu {vehiculo}: {concepto}. ¿Deseas que te reservemos espacio esta semana?",
    waba_template_name: null,
    waba_template_lang: "es_MX",
    activa: true,
  },
  {
    codigo: "CITA_24H",
    nombre: "Recordatorio de Cita Programada (24 horas antes)",
    tipo: "CITA_24H",
    dias_intervalo: 1,
    km_intervalo: null,
    palabras_clave: [],
    plantilla_mensaje:
      "Hola {cliente}, te recordamos tu cita en {taller} para tu {vehiculo} el {fecha_cita} a las {hora_cita} ({concepto}). ¡Te esperamos!",
    waba_template_name: null,
    waba_template_lang: "es_MX",
    activa: true,
  },
];

export function normalizeText(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function daysBetween(fromIso: string, now: Date): number {
  const from = new Date(fromIso);
  if (Number.isNaN(from.getTime())) return -1;
  return Math.floor((now.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

export function renderReminderTemplate(
  template: string,
  vars: Record<string, string | number | null | undefined>
): string {
  let out = String(template || "");
  for (const [key, val] of Object.entries(vars)) {
    const safeVal = val === null || val === undefined ? "" : String(val);
    out = out.split(`{${key}}`).join(safeVal);
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

export function matchesKeywords(texto: string, keywords: string[]): boolean {
  if (!keywords || keywords.length === 0) return true;
  const hay = normalizeText(texto);
  if (!hay) return false;
  return keywords.some((kw) => {
    const cleanKw = normalizeText(kw);
    return cleanKw.length > 0 && hay.includes(cleanKw);
  });
}

/**
 * Evalúa reglas de mantenimiento por tiempo / kilometraje contra el historial de órdenes cerradas.
 * Toma únicamente la ÚLTIMA orden que cumple cada regla por vehículo para evitar duplicados históricos.
 */
export function evaluateServiceReminders(params: {
  ordenes: OrdenHistorialRecordatorio[];
  reglas: ReglaRecordatorioConfig[];
  tallerNombre: string;
  now?: Date;
  existingDedupKeys: Set<string>;
}): CandidatoRecordatorio[] {
  const now = params.now || new Date();
  const activeRules = params.reglas.filter(
    (r) => r.activa && (r.tipo === "TIEMPO_SERVICIO" || r.tipo === "KM_ESTIMADO")
  );
  if (activeRules.length === 0 || params.ordenes.length === 0) return [];

  const results: CandidatoRecordatorio[] = [];

  for (const rule of activeRules) {
    // Encontrar la orden más reciente por vehículo que haga match con las palabras clave de la regla
    const latestByVehicle = new Map<string, OrdenHistorialRecordatorio>();

    for (const orden of params.ordenes) {
      if (!orden.vehiculo_id) continue;
      if (!matchesKeywords(orden.conceptos_texto, rule.palabras_clave)) continue;

      const prev = latestByVehicle.get(orden.vehiculo_id);
      if (!prev || new Date(orden.fecha_cierre).getTime() > new Date(prev.fecha_cierre).getTime()) {
        latestByVehicle.set(orden.vehiculo_id, orden);
      }
    }

    for (const orden of latestByVehicle.values()) {
      const cleanPhone = sanitizeMxWhatsAppPhone(orden.cliente_telefono || "");
      if (!cleanPhone) continue;

      const elapsedDays = daysBetween(orden.fecha_cierre, now);
      if (elapsedDays < 0) continue;

      const kmDelta =
        orden.vehiculo_km_actual !== null &&
        orden.orden_km_ingreso !== null &&
        orden.vehiculo_km_actual > orden.orden_km_ingreso
          ? orden.vehiculo_km_actual - orden.orden_km_ingreso
          : 0;

      const dueByTime = elapsedDays >= rule.dias_intervalo;
      const dueByKm =
        rule.km_intervalo !== null && rule.km_intervalo > 0 && kmDelta >= rule.km_intervalo;

      if (!dueByTime && !dueByKm) continue;

      const dedupKey = `${rule.codigo}:${orden.vehiculo_id}:${orden.id}`;
      if (params.existingDedupKeys.has(dedupKey)) continue;

      const mensaje = renderReminderTemplate(rule.plantilla_mensaje, {
        cliente: orden.cliente_nombre || "Cliente",
        vehiculo: orden.vehiculo_label || "tu vehículo",
        taller: params.tallerNombre || "tu taller",
        dias: elapsedDays,
        km: kmDelta,
      });

      results.push({
        regla_id: rule.id || null,
        regla_codigo: rule.codigo,
        regla_nombre: rule.nombre,
        cliente_id: orden.cliente_id,
        vehiculo_id: orden.vehiculo_id,
        orden_origen_id: orden.id,
        cita_id: null,
        trabajo_diferido_id: null,
        dedup_key: dedupKey,
        telefono: cleanPhone,
        mensaje,
        waba_template_name: rule.waba_template_name,
        waba_template_lang: rule.waba_template_lang || "es_MX",
        waba_body_params: [
          orden.cliente_nombre || "Cliente",
          orden.vehiculo_label || "tu vehículo",
          String(elapsedDays),
        ],
        motivo_disparo: dueByKm
          ? `Kilometraje acumulado (+${kmDelta.toLocaleString("es-MX")} km)`
          : `${elapsedDays} días desde último servicio`,
      });
    }
  }

  return results;
}

/**
 * Evalúa trabajos diferidos no resueltos cuya fecha_recordatorio ya venció o superaron dias_intervalo.
 */
export function evaluateDeferredWorkReminders(params: {
  diferidos: TrabajoDiferidoRecordatorio[];
  reglas: ReglaRecordatorioConfig[];
  tallerNombre: string;
  now?: Date;
  existingDedupKeys: Set<string>;
}): CandidatoRecordatorio[] {
  const now = params.now || new Date();
  const rule = params.reglas.find((r) => r.activa && r.tipo === "TRABAJO_DIFERIDO");
  if (!rule || params.diferidos.length === 0) return [];

  const results: CandidatoRecordatorio[] = [];

  for (const item of params.diferidos) {
    if (item.resuelto === true) continue;
    const cleanPhone = sanitizeMxWhatsAppPhone(item.cliente_telefono || "");
    if (!cleanPhone) continue;

    let isDue = false;
    let motivo = "";

    if (item.fecha_recordatorio) {
      const target = new Date(item.fecha_recordatorio);
      if (!Number.isNaN(target.getTime()) && target.getTime() <= now.getTime()) {
        isDue = true;
        motivo = `Fecha programada alcanzada (${item.fecha_recordatorio.slice(0, 10)})`;
      }
    } else {
      const elapsed = daysBetween(item.created_at, now);
      if (elapsed >= rule.dias_intervalo) {
        isDue = true;
        motivo = `${elapsed} días desde diagnóstico diferido`;
      }
    }

    if (!isDue) continue;

    const dedupKey = `${rule.codigo}:${item.id}`;
    if (params.existingDedupKeys.has(dedupKey)) continue;

    const mensaje = renderReminderTemplate(rule.plantilla_mensaje, {
      cliente: item.cliente_nombre || "Cliente",
      vehiculo: item.vehiculo_label || "tu vehículo",
      taller: params.tallerNombre || "tu taller",
      concepto: item.concepto,
    });

    results.push({
      regla_id: rule.id || null,
      regla_codigo: rule.codigo,
      regla_nombre: rule.nombre,
      cliente_id: item.cliente_id,
      vehiculo_id: item.vehiculo_id,
      orden_origen_id: item.orden_origen_id,
      cita_id: null,
      trabajo_diferido_id: item.id,
      dedup_key: dedupKey,
      telefono: cleanPhone,
      mensaje,
      waba_template_name: rule.waba_template_name,
      waba_template_lang: rule.waba_template_lang || "es_MX",
      waba_body_params: [
        item.cliente_nombre || "Cliente",
        item.vehiculo_label || "tu vehículo",
        item.concepto,
      ],
      motivo_disparo: motivo,
    });
  }

  return results;
}

/**
 * Evalúa citas próximas dentro de la ventana de 24 horas que aún no tienen recordatorio enviado.
 */
export function evaluateAppointmentReminders(params: {
  citas: CitaRecordatorioInput[];
  reglas: ReglaRecordatorioConfig[];
  tallerNombre: string;
  now?: Date;
  existingDedupKeys: Set<string>;
}): CandidatoRecordatorio[] {
  const now = params.now || new Date();
  const rule = params.reglas.find((r) => r.activa && r.tipo === "CITA_24H");
  if (!rule || params.citas.length === 0) return [];

  const results: CandidatoRecordatorio[] = [];
  const horizonMs = 26 * 60 * 60 * 1000;

  for (const cita of params.citas) {
    if (cita.recordatorio_24h_enviado_at) continue;
    const est = String(cita.estatus || "").trim().toLowerCase();
    if (est !== "programada" && est !== "pendiente" && est !== "confirmada") continue;

    const citaTime = new Date(cita.fecha_hora);
    if (Number.isNaN(citaTime.getTime())) continue;

    const diffMs = citaTime.getTime() - now.getTime();
    if (diffMs <= 0 || diffMs > horizonMs) continue;

    const cleanPhone = sanitizeMxWhatsAppPhone(cita.cliente_telefono || "");
    if (!cleanPhone) continue;

    const dedupKey = `${rule.codigo}:${cita.id}`;
    if (params.existingDedupKeys.has(dedupKey)) continue;

    const fechaStr = citaTime.toLocaleDateString("es-MX", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      timeZone: "America/Mexico_City",
    });
    const horaStr = citaTime.toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Mexico_City",
    });

    const mensaje = renderReminderTemplate(rule.plantilla_mensaje, {
      cliente: cita.cliente_nombre || "Cliente",
      vehiculo: cita.vehiculo_label || "tu vehículo",
      taller: params.tallerNombre || "tu taller",
      fecha_cita: fechaStr,
      hora_cita: horaStr,
      concepto: cita.motivo || "servicio programado",
    });

    results.push({
      regla_id: rule.id || null,
      regla_codigo: rule.codigo,
      regla_nombre: rule.nombre,
      cliente_id: cita.cliente_id,
      vehiculo_id: cita.vehiculo_id,
      orden_origen_id: null,
      cita_id: cita.id,
      trabajo_diferido_id: null,
      dedup_key: dedupKey,
      telefono: cleanPhone,
      mensaje,
      waba_template_name: rule.waba_template_name,
      waba_template_lang: rule.waba_template_lang || "es_MX",
      waba_body_params: [
        cita.cliente_nombre || "Cliente",
        cita.vehiculo_label || "tu vehículo",
        `${fechaStr} ${horaStr}`,
      ],
      motivo_disparo: `Cita próxima (${fechaStr} ${horaStr})`,
    });
  }

  return results;
}
