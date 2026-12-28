import { describe, it, expect } from "vitest";
import {
  DEFAULT_REMINDER_RULES,
  evaluateServiceReminders,
  evaluateDeferredWorkReminders,
  evaluateAppointmentReminders,
  renderReminderTemplate,
  matchesKeywords,
} from "../lib/recordatoriosEngine";

describe("recordatoriosEngine (Bloque 3B.6)", () => {
  const now = new Date("2026-12-28T15:00:00.000Z");

  it("renderReminderTemplate reemplaza placeholders sin dejar espacios dobles", () => {
    const out = renderReminderTemplate(
      "Hola {cliente}, tu {vehiculo} en {taller} lleva {dias} días.",
      { cliente: "Carlos", vehiculo: "Nissan Versa 2021", taller: "Taller Cova", dias: 185 }
    );
    expect(out).toBe("Hola Carlos, tu Nissan Versa 2021 en Taller Cova lleva 185 días.");
  });

  it("matchesKeywords normaliza acentos y mayúsculas", () => {
    expect(matchesKeywords("AFINACIÓN MAYOR + CAMBIO DE ACEITE", ["afinacion"])).toBe(true);
    expect(matchesKeywords("Cambio de amortiguadores", ["aceite", "alineacion"])).toBe(false);
  });

  it("evaluateServiceReminders toma solo la orden más reciente por vehículo y respeta deduplicación", () => {
    const ordenes = [
      {
        id: "ord-old",
        cliente_id: "cli-1",
        cliente_nombre: "Ana López",
        cliente_telefono: "6141234567",
        vehiculo_id: "veh-1",
        vehiculo_label: "Honda CR-V 2020",
        vehiculo_km_actual: 62000,
        orden_km_ingreso: 50000,
        fecha_cierre: "2026-01-10T12:00:00.000Z", // >350 días
        conceptos_texto: "Cambio de aceite sintético",
      },
      {
        id: "ord-recent",
        cliente_id: "cli-1",
        cliente_nombre: "Ana López",
        cliente_telefono: "6141234567",
        vehiculo_id: "veh-1",
        vehiculo_label: "Honda CR-V 2020",
        vehiculo_km_actual: 62000,
        orden_km_ingreso: 61000,
        fecha_cierre: "2026-11-15T12:00:00.000Z", // solo 43 días y +1000 km -> NO vence
        conceptos_texto: "Afinación y cambio de aceite",
      },
      {
        id: "ord-due-time",
        cliente_id: "cli-2",
        cliente_nombre: "Luis Pérez",
        cliente_telefono: "6149876543",
        vehiculo_id: "veh-2",
        vehiculo_label: "VW Jetta 2019",
        vehiculo_km_actual: 80000,
        orden_km_ingreso: 79000,
        fecha_cierre: "2026-06-01T12:00:00.000Z", // 210 días -> SÍ vence por tiempo
        conceptos_texto: "Alineación y balanceo 4 ruedas",
      },
      {
        id: "ord-due-km",
        cliente_id: "cli-3",
        cliente_nombre: "Flotilla Norte",
        cliente_telefono: "6145550199",
        vehiculo_id: "veh-3",
        vehiculo_label: "Nissan NP300 2022",
        vehiculo_km_actual: 112000,
        orden_km_ingreso: 100000, // +12,000 km en 60 días -> SÍ vence por KM
        fecha_cierre: "2026-10-28T12:00:00.000Z",
        conceptos_texto: "Servicio menor aceite 5W30",
      },
    ];

    const res = evaluateServiceReminders({
      ordenes,
      reglas: DEFAULT_REMINDER_RULES,
      tallerNombre: "Taller Cova",
      now,
      existingDedupKeys: new Set(["ALINEACION_BALANCEO:veh-2:ord-due-time"]),
    });

    // veh-1 NO vence porque ord-recent es reciente
    // veh-2 está deduplicado en existingDedupKeys
    // veh-3 SÍ vence por KM (+12,000 km)
    expect(res).toHaveLength(1);
    expect(res[0].vehiculo_id).toBe("veh-3");
    expect(res[0].regla_codigo).toBe("AFINACION_ACEITE");
    expect(res[0].telefono).toBe("526145550199");
    expect(res[0].motivo_disparo).toContain("Kilometraje");
  });

  it("evaluateDeferredWorkReminders dispara solo diferidos no resueltos vencidos", () => {
    const res = evaluateDeferredWorkReminders({
      diferidos: [
        {
          id: "dif-1",
          cliente_id: "cli-1",
          cliente_nombre: "Pedro",
          cliente_telefono: "6141112233",
          vehiculo_id: "veh-1",
          vehiculo_label: "Ford Ranger 2021",
          orden_origen_id: "ord-1",
          concepto: "Cambio de balatas traseras",
          fecha_recordatorio: "2026-12-20",
          created_at: "2026-12-01T10:00:00.000Z",
          resuelto: false,
        },
        {
          id: "dif-2",
          cliente_id: "cli-2",
          cliente_nombre: "María",
          cliente_telefono: "6141112244",
          vehiculo_id: "veh-2",
          vehiculo_label: "Kia Rio 2022",
          orden_origen_id: null,
          concepto: "Amortiguadores",
          fecha_recordatorio: "2027-01-15", // futuro
          created_at: "2026-12-25T10:00:00.000Z",
          resuelto: false,
        },
        {
          id: "dif-3",
          cliente_id: "cli-3",
          cliente_nombre: "Juan",
          cliente_telefono: "6141112255",
          vehiculo_id: "veh-3",
          vehiculo_label: "Mazda 3",
          orden_origen_id: null,
          concepto: "Batería",
          fecha_recordatorio: "2026-12-01",
          created_at: "2026-11-10T10:00:00.000Z",
          resuelto: true, // ya resuelto
        },
      ],
      reglas: DEFAULT_REMINDER_RULES,
      tallerNombre: "Taller Cova",
      now,
      existingDedupKeys: new Set(),
    });

    expect(res).toHaveLength(1);
    expect(res[0].trabajo_diferido_id).toBe("dif-1");
    expect(res[0].mensaje).toContain("Cambio de balatas traseras");
  });

  it("evaluateAppointmentReminders dispara solo citas dentro de 24h sin recordatorio previo", () => {
    const res = evaluateAppointmentReminders({
      citas: [
        {
          id: "cita-1",
          cliente_id: "cli-1",
          cliente_nombre: "Sofía",
          cliente_telefono: "6142223344",
          vehiculo_id: "veh-1",
          vehiculo_label: "Toyota Corolla 2023",
          fecha_hora: "2026-12-29T10:00:00.000Z", // 19 horas adelante -> SÍ
          motivo: "Afinación 20k",
          estatus: "Confirmada",
          recordatorio_24h_enviado_at: null,
        },
        {
          id: "cita-2",
          cliente_id: "cli-2",
          cliente_nombre: "Jorge",
          cliente_telefono: "6142223355",
          vehiculo_id: "veh-2",
          vehiculo_label: "Chevy 2010",
          fecha_hora: "2026-12-30T16:00:00.000Z", // >24h -> NO
          motivo: "Frenos",
          estatus: "Pendiente",
          recordatorio_24h_enviado_at: null,
        },
        {
          id: "cita-3",
          cliente_id: "cli-3",
          cliente_nombre: "Raúl",
          cliente_telefono: "6142223366",
          vehiculo_id: "veh-3",
          vehiculo_label: "Aveo 2018",
          fecha_hora: "2026-12-29T08:00:00.000Z",
          motivo: "Llantas",
          estatus: "Confirmada",
          recordatorio_24h_enviado_at: "2026-12-28T10:00:00.000Z", // ya enviado -> NO
        },
      ],
      reglas: DEFAULT_REMINDER_RULES,
      tallerNombre: "Taller Cova",
      now,
      existingDedupKeys: new Set(),
    });

    expect(res).toHaveLength(1);
    expect(res[0].cita_id).toBe("cita-1");
    expect(res[0].dedup_key).toBe("CITA_24H:cita-1");
  });
});
