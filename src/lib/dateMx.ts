/**
 * Helpers centralizados de fecha/hora para talleres en México (America/Mexico_City).
 * Evita desfases UTC a partir de las 18:00 hora centro (00:00 UTC del día siguiente).
 */

export const DEFAULT_MX_TIMEZONE = "America/Mexico_City";

/**
 * Devuelve "YYYY-MM-DD" en zona horaria de México (no UTC).
 */
export function getMexicoDateYmd(date: Date = new Date(), timeZone = DEFAULT_MX_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

/**
 * Devuelve año y mes ("01"-"12") actuales en zona horaria de México.
 */
export function getMexicoYearMonth(date: Date = new Date(), timeZone = DEFAULT_MX_TIMEZONE): {
  year: number;
  month: string;
  monthStartIso: string;
} {
  const ymd = getMexicoDateYmd(date, timeZone);
  const [yStr, mStr] = ymd.split("-");
  return {
    year: Number(yStr),
    month: mStr,
    monthStartIso: `${yStr}-${mStr}-01T00:00:00-06:00`,
  };
}

/**
 * Parsea "YYYY-MM-DD" como fecha local (medianoche local, no UTC 00:00Z).
 */
export function parseDateOnlyLocal(ymd: string): Date {
  const clean = String(ymd || "").trim().slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  if (!y || !m || !d) return new Date(ymd);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Convierte un rango "YYYY-MM-DD" a límites ISO con offset estándar de México (-06:00)
 * para filtros `.gte("created_at", ...)` / `.lte("created_at", ...)` en Supabase.
 */
export function toMexicoDayBoundsIso(ymd: string): { startIso: string; endIso: string } {
  const clean = String(ymd || "").trim().slice(0, 10);
  return {
    startIso: `${clean}T00:00:00-06:00`,
    endIso: `${clean}T23:59:59.999-06:00`,
  };
}
