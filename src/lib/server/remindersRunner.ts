import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_REMINDER_RULES,
  evaluateAppointmentReminders,
  evaluateDeferredWorkReminders,
  evaluateServiceReminders,
  type CandidatoRecordatorio,
  type CitaRecordatorioInput,
  type OrdenHistorialRecordatorio,
  type ReglaRecordatorioConfig,
  type TrabajoDiferidoRecordatorio,
} from "@/lib/recordatoriosEngine";
import { assertTenantWritableServer } from "@/lib/server/tenantGuard";
import { sendMetaWabaTemplateMessage } from "@/lib/whatsappDual";

export interface TenantReminderRunResult {
  empresaId: string;
  skipped?: boolean;
  skipReason?: string;
  mode: "META_WABA_CLOUD" | "WA_ME_MANUAL";
  evaluated: number;
  enqueued: number;
  sentWaba: number;
  failedWaba: number;
  candidates?: CandidatoRecordatorio[];
}

function formatVehiculoLabel(v?: {
  marca?: string | null;
  modelo?: string | null;
  anio?: number | null;
  placas?: string | null;
} | null): string {
  if (!v) return "tu vehículo";
  const base = [v.marca, v.modelo, v.anio].filter(Boolean).join(" ").trim();
  if (v.placas) return `${base || "vehículo"} (${v.placas})`;
  return base || "tu vehículo";
}

/**
 * Ejecuta el motor determinista de recordatorios para un tenant específico.
 * - Respeta assertTenantWritableServer (omite tenants SUSPENDIDO o SOLO_LECTURA).
 * - Consulta deduplicación exclusivamente por `dedup_key` candidatos (sin límite de 1,000 filas).
 * - Patrón atómico Claim-First: inserta en `recordatorios_log` con ON CONFLICT DO NOTHING
 *   ANTES de invocar Meta WABA, eliminando race conditions y dobles envíos.
 * - Solo despacha automáticamente por Meta WABA cuando la regla tiene plantilla aprobada
 *   (`waba_template_name`), evitando errores #131047 fuera de la ventana de 24h.
 */
export async function runRemindersForTenant(
  admin: SupabaseClient,
  empresaId: string,
  options?: { dryRun?: boolean; dispatchWaba?: boolean; now?: Date }
): Promise<TenantReminderRunResult> {
  const dryRun = options?.dryRun === true;
  const dispatchWaba = options?.dispatchWaba !== false;
  const now = options?.now || new Date();

  const writeGuard = await assertTenantWritableServer(admin, empresaId);
  if (!writeGuard.ok) {
    return {
      empresaId,
      skipped: true,
      skipReason: writeGuard.error,
      mode: "WA_ME_MANUAL",
      evaluated: 0,
      enqueued: 0,
      sentWaba: 0,
      failedWaba: 0,
    };
  }

  const [
    { data: empresaRow },
    { data: reglasRows },
    { data: wabaInteg },
    { data: wabaSecret },
  ] = await Promise.all([
    admin
      .from("empresas")
      .select("nombre_comercial")
      .eq("id", empresaId)
      .maybeSingle(),
    admin
      .from("recordatorios_reglas")
      .select("*")
      .eq("empresa_id", empresaId),
    admin
      .from("tenant_integrations")
      .select("estatus, config_publica")
      .eq("empresa_id", empresaId)
      .eq("provider", "WHATSAPP_WABA")
      .maybeSingle(),
    admin
      .from("tenant_integration_secrets")
      .select("access_token")
      .eq("empresa_id", empresaId)
      .eq("provider", "WHATSAPP_WABA")
      .maybeSingle(),
  ]);

  const tallerNombre = String(empresaRow?.nombre_comercial || "tu taller");
  const wabaCfg = (wabaInteg?.config_publica || {}) as { phone_number_id?: string };
  const hasWaba =
    wabaInteg?.estatus === "CONECTADO" &&
    Boolean(wabaCfg.phone_number_id) &&
    Boolean(wabaSecret?.access_token);
  const mode: "META_WABA_CLOUD" | "WA_ME_MANUAL" = hasWaba
    ? "META_WABA_CLOUD"
    : "WA_ME_MANUAL";

  const reglas: ReglaRecordatorioConfig[] =
    reglasRows && reglasRows.length > 0
      ? (reglasRows as ReglaRecordatorioConfig[])
      : DEFAULT_REMINDER_RULES;

  // Ventana de 18 meses para órdenes cerradas y 26h para citas próximas
  const lookbackIso = new Date(
    now.getTime() - 540 * 24 * 60 * 60 * 1000
  ).toISOString();
  const horizonIso = new Date(now.getTime() + 26 * 60 * 60 * 1000).toISOString();

  const [{ data: ordenesRaw }, { data: diferidosRaw }, { data: citasRaw }] =
    await Promise.all([
      admin
        .from("ordenes_servicio")
        .select(
          `id, cliente_id, vehiculo_id, estado, estatus_pago, kilometraje_ingreso, fecha_entrega, fecha_ingreso, diagnostico_tecnico, notas_recepcion,
           cliente:clientes(nombre, telefono),
           vehiculo:vehiculos(marca, modelo, anio, placas, kilometraje_actual),
           servicios:orden_servicio_servicios(concepto_personalizado, servicio:servicios_taller(nombre)),
           refacciones:orden_servicio_refacciones(nombre)`
        )
        .eq("empresa_id", empresaId)
        .in("estado", ["Entregado", "Listo para Entrega"])
        .gte("fecha_ingreso", lookbackIso)
        .order("fecha_ingreso", { ascending: false })
        .limit(2000),
      admin
        .from("trabajos_diferidos")
        .select(
          `id, cliente_id, vehiculo_id, orden_origen_id, concepto, fecha_recordatorio, created_at, resuelto,
           cliente:clientes(nombre, telefono),
           vehiculo:vehiculos(marca, modelo, anio, placas)`
        )
        .eq("empresa_id", empresaId)
        .or("resuelto.is.null,resuelto.eq.false")
        .limit(500),
      admin
        .from("citas")
        .select(
          `id, cliente_id, vehiculo_id, fecha_cita, motivo, estado, recordatorio_24h_enviado_at,
           cliente:clientes(nombre, telefono),
           vehiculo:vehiculos(marca, modelo, anio, placas)`
        )
        .eq("empresa_id", empresaId)
        .is("recordatorio_24h_enviado_at", null)
        .gte("fecha_cita", now.toISOString())
        .lte("fecha_cita", horizonIso)
        .limit(300),
    ]);

  // Normalizar órdenes
  const ordenes: OrdenHistorialRecordatorio[] = (ordenesRaw || [])
    .filter((o: Record<string, unknown>) => Boolean(o.cliente_id && o.vehiculo_id))
    .map((o: Record<string, unknown>) => {
      const cli = o.cliente as { nombre?: string; telefono?: string } | null;
      const veh = o.vehiculo as {
        marca?: string;
        modelo?: string;
        anio?: number;
        placas?: string;
        kilometraje_actual?: number;
      } | null;
      const svcs = (o.servicios || []) as Array<{
        concepto_personalizado?: string | null;
        servicio?: { nombre?: string | null } | null;
      }>;
      const refs = (o.refacciones || []) as Array<{ nombre?: string | null }>;

      const conceptos = [
        o.diagnostico_tecnico,
        o.notas_recepcion,
        ...svcs.map((s) => s.concepto_personalizado || s.servicio?.nombre || ""),
        ...refs.map((r) => r.nombre || ""),
      ]
        .filter(Boolean)
        .join(" ");

      return {
        id: String(o.id),
        cliente_id: String(o.cliente_id),
        cliente_nombre: cli?.nombre || "Cliente",
        cliente_telefono: cli?.telefono || null,
        vehiculo_id: String(o.vehiculo_id),
        vehiculo_label: formatVehiculoLabel(veh),
        vehiculo_km_actual:
          typeof veh?.kilometraje_actual === "number" ? veh.kilometraje_actual : null,
        orden_km_ingreso:
          typeof o.kilometraje_ingreso === "number" ? o.kilometraje_ingreso : null,
        fecha_cierre: String(o.fecha_entrega || o.fecha_ingreso),
        conceptos_texto: conceptos,
      };
    });

  // Normalizar diferidos
  const diferidos: TrabajoDiferidoRecordatorio[] = (diferidosRaw || []).map(
    (d: Record<string, unknown>) => {
      const cli = d.cliente as { nombre?: string; telefono?: string } | null;
      const veh = d.vehiculo as {
        marca?: string;
        modelo?: string;
        anio?: number;
        placas?: string;
      } | null;
      return {
        id: String(d.id),
        cliente_id: String(d.cliente_id),
        cliente_nombre: cli?.nombre || "Cliente",
        cliente_telefono: cli?.telefono || null,
        vehiculo_id: d.vehiculo_id ? String(d.vehiculo_id) : null,
        vehiculo_label: formatVehiculoLabel(veh),
        orden_origen_id: d.orden_origen_id ? String(d.orden_origen_id) : null,
        concepto: String(d.concepto || ""),
        fecha_recordatorio: d.fecha_recordatorio ? String(d.fecha_recordatorio) : null,
        created_at: String(d.created_at),
        resuelto: d.resuelto === true,
      };
    }
  );

  // Normalizar citas
  const citas: CitaRecordatorioInput[] = (citasRaw || [])
    .filter((c: Record<string, unknown>) => Boolean(c.cliente_id))
    .map((c: Record<string, unknown>) => {
      const cli = c.cliente as { nombre?: string; telefono?: string } | null;
      const veh = c.vehiculo as {
        marca?: string;
        modelo?: string;
        anio?: number;
        placas?: string;
      } | null;
      return {
        id: String(c.id),
        cliente_id: String(c.cliente_id),
        cliente_nombre: cli?.nombre || "Cliente",
        cliente_telefono: cli?.telefono || null,
        vehiculo_id: c.vehiculo_id ? String(c.vehiculo_id) : null,
        vehiculo_label: formatVehiculoLabel(veh),
        fecha_hora: String(c.fecha_cita),
        motivo: String(c.motivo || ""),
        estatus: String(c.estado || ""),
        recordatorio_24h_enviado_at: c.recordatorio_24h_enviado_at
          ? String(c.recordatorio_24h_enviado_at)
          : null,
      };
    });

  // 1) Evaluar candidatos sin filtrar aún por historial completo (evita truncamiento de 1,000 filas)
  const rawCandidates: CandidatoRecordatorio[] = [
    ...evaluateServiceReminders({
      ordenes,
      reglas,
      tallerNombre,
      now,
      existingDedupKeys: new Set(),
    }),
    ...evaluateDeferredWorkReminders({
      diferidos,
      reglas,
      tallerNombre,
      now,
      existingDedupKeys: new Set(),
    }),
    ...evaluateAppointmentReminders({
      citas,
      reglas,
      tallerNombre,
      now,
      existingDedupKeys: new Set(),
    }),
  ];

  // 2) Consultar SOLO los dedup_key candidatos en chunks de 200
  const existingDedupKeys = new Set<string>();
  const allCandidateKeys = rawCandidates.map((c) => c.dedup_key);
  for (let i = 0; i < allCandidateKeys.length; i += 200) {
    const chunk = allCandidateKeys.slice(i, i + 200);
    const { data: existingChunk } = await admin
      .from("recordatorios_log")
      .select("dedup_key")
      .eq("empresa_id", empresaId)
      .in("dedup_key", chunk);
    for (const row of existingChunk || []) {
      existingDedupKeys.add(String((row as { dedup_key: string }).dedup_key));
    }
  }

  const candidates = rawCandidates.filter(
    (c) => !existingDedupKeys.has(c.dedup_key)
  );

  if (dryRun) {
    return {
      empresaId,
      mode,
      evaluated: candidates.length,
      enqueued: 0,
      sentWaba: 0,
      failedWaba: 0,
      candidates,
    };
  }

  let enqueued = 0;
  let sentWaba = 0;
  let failedWaba = 0;

  for (const cand of candidates) {
    // Meta WABA exige plantilla aprobada para mensajes proactivos fuera de la ventana 24h.
    // Si no hay waba_template_name configurado, se deja PENDIENTE para envío 1-clic wa.me.
    const canAutoSendWaba =
      hasWaba &&
      dispatchWaba &&
      Boolean(cand.waba_template_name) &&
      Boolean(wabaCfg.phone_number_id) &&
      Boolean(wabaSecret?.access_token);

    // 3) CLAIM-FIRST atómico: reservar en DB ANTES de llamar a Meta WABA
    const { data: claimed, error: claimErr } = await admin
      .from("recordatorios_log")
      .upsert(
        {
          empresa_id: empresaId,
          regla_id: cand.regla_id,
          regla_codigo: cand.regla_codigo,
          cliente_id: cand.cliente_id,
          vehiculo_id: cand.vehiculo_id,
          orden_origen_id: cand.orden_origen_id,
          cita_id: cand.cita_id,
          trabajo_diferido_id: cand.trabajo_diferido_id,
          dedup_key: cand.dedup_key,
          telefono: cand.telefono,
          mensaje: cand.mensaje,
          canal: canAutoSendWaba ? "META_WABA_CLOUD" : "WA_ME_MANUAL",
          estatus: "PENDIENTE",
        },
        { onConflict: "empresa_id,dedup_key", ignoreDuplicates: true }
      )
      .select("id")
      .maybeSingle();

    // Si ya fue reclamado por otro proceso concurrente o hubo conflicto, jamás reenviar
    if (claimErr || !claimed?.id) {
      continue;
    }

    enqueued++;

    if (canAutoSendWaba && wabaCfg.phone_number_id && wabaSecret?.access_token && cand.waba_template_name) {
      const sent = await sendMetaWabaTemplateMessage({
        phoneNumberId: wabaCfg.phone_number_id,
        accessToken: wabaSecret.access_token,
        toPhone: cand.telefono,
        templateName: cand.waba_template_name,
        languageCode: cand.waba_template_lang || "es_MX",
        bodyParams: cand.waba_body_params,
      });

      if (sent.ok) {
        const enviadoAt = new Date().toISOString();
        await admin
          .from("recordatorios_log")
          .update({
            estatus: "ENVIADO",
            external_message_id: sent.messageId || null,
            enviado_at: enviadoAt,
          })
          .eq("id", claimed.id)
          .eq("empresa_id", empresaId);
        sentWaba++;

        if (cand.cita_id) {
          await admin
            .from("citas")
            .update({ recordatorio_24h_enviado_at: enviadoAt })
            .eq("id", cand.cita_id)
            .eq("empresa_id", empresaId);
        }
      } else {
        await admin
          .from("recordatorios_log")
          .update({
            estatus: "FALLIDO",
            error_detalle: sent.error || "Error despachando vía Meta WABA",
          })
          .eq("id", claimed.id)
          .eq("empresa_id", empresaId);
        failedWaba++;
      }
    }
  }

  return {
    empresaId,
    mode,
    evaluated: candidates.length,
    enqueued,
    sentWaba,
    failedWaba,
  };
}
