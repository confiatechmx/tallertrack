import { describe, it, expect } from "vitest";
import {
  detectBayConflict,
  isEligibleFor24hReminder,
  buildAppointmentReminderText,
} from "@/lib/agendaEngine";

describe("agendaEngine", () => {
  it("detects overlapping appointments on the same bay and ignores cancelled ones", () => {
    const existing = [
      {
        id: "c1",
        fecha_cita: "2026-12-29T10:00:00.000Z",
        duracion_minutos: 60,
        bahia_rampa: "Rampa 1",
        estado: "Programada",
      },
      {
        id: "c2",
        fecha_cita: "2026-12-29T12:00:00.000Z",
        duracion_minutos: 60,
        bahia_rampa: "Rampa 1",
        estado: "Cancelada",
      },
    ];

    expect(
      detectBayConflict(existing, {
        fechaCitaIso: "2026-12-29T10:30:00.000Z",
        duracionMinutos: 60,
        bahiaRampa: "Rampa 1",
      }).hasConflict
    ).toBe(true);

    // Adjacent slot (11:00) on same bay is free
    expect(
      detectBayConflict(existing, {
        fechaCitaIso: "2026-12-29T11:00:00.000Z",
        duracionMinutos: 60,
        bahiaRampa: "Rampa 1",
      }).hasConflict
    ).toBe(false);

    // Same time on different bay is free
    expect(
      detectBayConflict(existing, {
        fechaCitaIso: "2026-12-29T10:30:00.000Z",
        duracionMinutos: 60,
        bahiaRampa: "Rampa 2",
      }).hasConflict
    ).toBe(false);

    // Overlapping cancelled appointment is free
    expect(
      detectBayConflict(existing, {
        fechaCitaIso: "2026-12-29T12:15:00.000Z",
        duracionMinutos: 60,
        bahiaRampa: "Rampa 1",
      }).hasConflict
    ).toBe(false);
  });

  it("identifies appointments within 24h reminder window", () => {
    const now = new Date("2026-12-28T10:00:00.000Z").getTime();
    expect(
      isEligibleFor24hReminder(
        { fecha_cita: "2026-12-29T09:00:00.000Z", estado: "Programada" },
        now
      )
    ).toBe(true);
    expect(
      isEligibleFor24hReminder(
        {
          fecha_cita: "2026-12-29T09:00:00.000Z",
          estado: "Programada",
          recordatorio_24h_enviado_at: "2026-12-28T08:00:00.000Z",
        },
        now
      )
    ).toBe(false);
  });

  it("formats appointment reminder message cleanly", () => {
    const msg = buildAppointmentReminderText({
      tallerNombre: "Taller Cova",
      clienteNombre: "Juan Pérez",
      vehiculoLabel: "Nissan Versa 2022",
      fechaCitaIso: "2026-12-29T16:00:00.000Z",
      motivo: "Afinación Mayor",
      bahiaRampa: "Rampa 1",
    });
    expect(msg).toContain("Taller Cova");
    expect(msg).toContain("Juan Pérez");
    expect(msg).toContain("Afinación Mayor");
    expect(msg).toContain("Rampa 1");
  });
});
