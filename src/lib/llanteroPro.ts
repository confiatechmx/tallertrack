/**
 * Motor especializado Llantero Pro:
 * - Búsqueda normalizada (ej. "2055516" -> 205/55 R16)
 * - Alertas de caducidad DOT (>24m aviso, >36m alerta, >60m vencida)
 * - Calculadora de equivalencias (±3% diámetro exterior total)
 */

export type DotAlertLevel = "OK" | "WARNING_24M" | "OLD_36M" | "EXPIRED_60M" | "UNKNOWN";

export interface TireMeasureLike {
  id: string;
  marca: string;
  modelo_llanta: string;
  ancho: number;
  perfil: number;
  rin: number;
  stock_actual: number;
  precio_venta: number;
  costo_adquisicion?: number | null;
  ubicacion_rack?: string | null;
  dot_anio?: string | null;
}

export interface TireEquivalenceMatch<T extends TireMeasureLike = TireMeasureLike> {
  tire: T;
  diameterMm: number;
  targetDiameterMm: number;
  diffMm: number;
  diffPct: number;
  withinTolerance: boolean;
}

/**
 * Extrae solo dígitos de una medida de llanta para soportar búsquedas rápidas
 * tipo "2055516" contra "205/55 R16" o "205-55-16".
 */
export function normalizeTireDigits(input: string): string {
  return String(input || "").replace(/[^\d]/g, "");
}

export function buildTireDigitsCode(ancho: number, perfil: number, rin: number): string {
  return `${ancho}${perfil}${rin}`;
}

export function matchesNormalizedTireQuery(
  tire: Pick<TireMeasureLike, "ancho" | "perfil" | "rin" | "marca" | "modelo_llanta" | "ubicacion_rack">,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  const qDigits = normalizeTireDigits(q);
  const tireDigits = buildTireDigitsCode(tire.ancho, tire.perfil, tire.rin);
  const dimText = `${tire.ancho}/${tire.perfil} r${tire.rin}`;

  if (qDigits.length >= 4 && tireDigits.includes(qDigits)) {
    return true;
  }

  return (
    tire.marca.toLowerCase().includes(q) ||
    tire.modelo_llanta.toLowerCase().includes(q) ||
    dimText.includes(q.replace(/\s+/g, " ")) ||
    dimText.replace(/\s+/g, "").includes(q.replace(/\s+/g, "")) ||
    (tire.ubicacion_rack || "").toLowerCase().includes(q)
  );
}

/**
 * Calcula antigüedad en meses a partir del código DOT (formato WWYY, ej. "1223" = semana 12 de 2023)
 * o año de 4 dígitos ("2023").
 */
export function parseDotAgeMonths(
  dotCode: string | null | undefined,
  now: Date = new Date()
): { monthsOld: number | null; alert: DotAlertLevel; formattedDate: string | null } {
  const raw = String(dotCode || "").replace(/[^\d]/g, "");
  if (!raw) return { monthsOld: null, alert: "UNKNOWN", formattedDate: null };

  let year: number;
  let monthIndex: number; // 0..11

  if (raw.length === 4) {
    const firstTwo = Number(raw.slice(0, 2));
    const lastTwo = Number(raw.slice(2, 4));

    if (firstTwo >= 19 && firstTwo <= 20 && raw.startsWith("20")) {
      // Año directo tipo "2023"
      year = Number(raw);
      monthIndex = 5;
    } else if (firstTwo >= 1 && firstTwo <= 53) {
      // Estándar DOT WWYY
      year = 2000 + lastTwo;
      monthIndex = Math.min(11, Math.floor(((firstTwo - 1) * 12) / 52));
    } else {
      return { monthsOld: null, alert: "UNKNOWN", formattedDate: null };
    }
  } else {
    return { monthsOld: null, alert: "UNKNOWN", formattedDate: null };
  }

  const mfgDate = new Date(year, monthIndex, 1);
  const monthsOld = Math.max(
    0,
    (now.getFullYear() - mfgDate.getFullYear()) * 12 + (now.getMonth() - mfgDate.getMonth())
  );

  let alert: DotAlertLevel = "OK";
  if (monthsOld >= 60) alert = "EXPIRED_60M";
  else if (monthsOld >= 36) alert = "OLD_36M";
  else if (monthsOld >= 24) alert = "WARNING_24M";

  const formattedDate = `${String(monthIndex + 1).padStart(2, "0")}/${year}`;
  return { monthsOld, alert, formattedDate };
}

/**
 * Diámetro exterior total en mm:
 * D = (rin * 25.4) + 2 * (ancho * (perfil / 100))
 */
export function computeTireOuterDiameterMm(ancho: number, perfil: number, rin: number): number {
  const sidewallMm = ancho * (perfil / 100);
  return Number((rin * 25.4 + 2 * sidewallMm).toFixed(1));
}

/**
 * Encuentra llantas equivalentes dentro de ±maxDiffPct% (estándar automotriz ±3%).
 */
export function findEquivalentTires<T extends TireMeasureLike>(
  target: { ancho: number; perfil: number; rin: number },
  catalog: T[],
  maxDiffPct = 3.0
): TireEquivalenceMatch<T>[] {
  const targetDiameterMm = computeTireOuterDiameterMm(target.ancho, target.perfil, target.rin);
  if (targetDiameterMm <= 0) return [];

  return catalog
    .map((tire) => {
      const diameterMm = computeTireOuterDiameterMm(tire.ancho, tire.perfil, tire.rin);
      const diffMm = Number((diameterMm - targetDiameterMm).toFixed(1));
      const diffPct = Number(((diffMm / targetDiameterMm) * 100).toFixed(2));
      const withinTolerance = Math.abs(diffPct) <= maxDiffPct;
      return {
        tire,
        diameterMm,
        targetDiameterMm,
        diffMm,
        diffPct,
        withinTolerance,
      };
    })
    .filter((m) => m.withinTolerance)
    .sort((a, b) => Math.abs(a.diffPct) - Math.abs(b.diffPct));
}
