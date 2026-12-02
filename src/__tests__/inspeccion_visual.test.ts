import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { calculateTargetDimensions } from "@/lib/media/imageCompressor";
import {
  INSPECCION_SLOTS_FIJOS,
  MAX_FOTOS_ADICIONALES,
  QUICK_DAMAGE_TAGS,
  buildInspectionStoragePath,
  calcularDiasRestantesExpiracion,
  formatBytesKB,
  getTipoFotoLabel,
  sortInspectionPhotos,
} from "@/services/inspeccionVisualService";

describe("Inspección Visual Fotográfica — Utilidades y Reglas", () => {
  it("define exactamente 5 slots fijos (4 lados + tablero) y máximo 10 adicionales", () => {
    expect(INSPECCION_SLOTS_FIJOS.map((s) => s.key)).toEqual([
      "frente",
      "trasera",
      "lateral_izq",
      "lateral_der",
      "tablero",
    ]);
    expect(MAX_FOTOS_ADICIONALES).toBe(10);
    expect(QUICK_DAMAGE_TAGS.length).toBeGreaterThanOrEqual(5);
    expect(QUICK_DAMAGE_TAGS).toContain("Rayón");
    expect(getTipoFotoLabel("frente")).toBe("Frente");
    expect(getTipoFotoLabel("tablero")).toBe("Tablero / Odómetro");
    expect(getTipoFotoLabel("adicional")).toBe("Daño / Detalle Adicional");
  });

  it("redimensiona imágenes horizontales y verticales manteniendo proporción sin hacer upscale", () => {
    // Horizontal 4000x3000 -> 1280x960
    expect(calculateTargetDimensions(4000, 3000, 1280)).toEqual({
      width: 1280,
      height: 960,
    });

    // Vertical 3000x4000 -> 960x1280
    expect(calculateTargetDimensions(3000, 4000, 1280)).toEqual({
      width: 960,
      height: 1280,
    });

    // Imagen ya pequeña 800x600 -> se mantiene igual (sin upscale)
    expect(calculateTargetDimensions(800, 600, 1280)).toEqual({
      width: 800,
      height: 600,
    });

    // Dimensiones inválidas
    expect(calculateTargetDimensions(0, 500, 1280)).toEqual({
      width: 0,
      height: 0,
    });
  });

  it("construye rutas aisladas por empresa y orden en Storage", () => {
    const path = buildInspectionStoragePath({
      empresaId: "b2ad09db-0a34-4876-9ca3-d584c40bd294",
      ordenId: "11eebc99-9c0b-4ef8-bb6d-6bb9bd380e01",
      tipoFoto: "tablero",
      extension: "webp",
      uniqueId: "abc123",
    });

    expect(path).toBe(
      "b2ad09db-0a34-4876-9ca3-d584c40bd294/11eebc99-9c0b-4ef8-bb6d-6bb9bd380e01/tablero_abc123.webp"
    );

    const sanitized = buildInspectionStoragePath({
      empresaId: "../bad/emp",
      ordenId: "ord/123",
      tipoFoto: "adicional",
      extension: "jpg",
      uniqueId: "u1",
    });
    expect(sanitized).toBe("bademp/ord123/adicional_u1.jpg");
  });

  it("calcula días restantes hasta expiración y formatea tamaños", () => {
    const baseMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    const plus30Days = new Date(baseMs + 30 * 24 * 60 * 60 * 1000).toISOString();
    const expired = new Date(baseMs - 1000).toISOString();

    expect(calcularDiasRestantesExpiracion(plus30Days, baseMs)).toBe(30);
    expect(calcularDiasRestantesExpiracion(expired, baseMs)).toBe(0);

    expect(formatBytesKB(0)).toBe("0 KB");
    expect(formatBytesKB(512)).toBe("512 B");
    expect(formatBytesKB(145 * 1024)).toBe("145 KB");
    expect(formatBytesKB(1.5 * 1024 * 1024)).toBe("1.50 MB");
  });

  it("ordena las fotos en secuencia fija (frente -> trasera -> izq -> der -> tablero) y luego adicionales por fecha", () => {
    const sorted = sortInspectionPhotos([
      { id: "6", tipo_foto: "adicional", created_at: "2026-12-02T10:05:00Z" },
      { id: "5", tipo_foto: "tablero", created_at: "2026-12-02T10:01:00Z" },
      { id: "7", tipo_foto: "adicional", created_at: "2026-12-02T10:03:00Z" },
      { id: "1", tipo_foto: "frente", created_at: "2026-12-02T10:04:00Z" },
      { id: "3", tipo_foto: "lateral_izq", created_at: "2026-12-02T10:02:00Z" },
      { id: "2", tipo_foto: "trasera", created_at: "2026-12-02T10:00:00Z" },
      { id: "4", tipo_foto: "lateral_der", created_at: "2026-12-02T10:06:00Z" },
    ]);

    expect(sorted.map((x) => x.id)).toEqual(["1", "2", "3", "4", "5", "7", "6"]);
  });
});
