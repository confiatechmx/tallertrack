/**
 * Motor puro de Importación Masiva (CSV / Excel) para Onboarding <48h:
 * - Catálogo de Llantas (`inventario_llantas_base`)
 * - Cartera de Clientes (`clientes`)
 * Valida fila por fila antes de insertar en Supabase.
 */

export type ImportEntity = "llantas" | "clientes";

export interface ParsedTireImportRow {
  marca: string;
  modelo_llanta: string;
  ancho: number;
  perfil: number;
  rin: number;
  indice_carga_velocidad: string;
  tipo_terreno: string;
  precio_venta: number;
  costo_adquisicion: number;
  stock_actual: number;
  stock_minimo: number;
  ubicacion_rack: string | null;
  dot_anio: string | null;
}

export interface ParsedClientImportRow {
  nombre: string;
  telefono: string;
  correo: string | null;
  rfc: string | null;
}

export interface ImportRowError {
  rowNumber: number;
  reason: string;
}

export interface BulkParseResult<T> {
  valid: T[];
  errors: ImportRowError[];
}

function normalizeKey(key: string): string {
  return String(key || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function getField(row: Record<string, unknown>, aliases: string[]): string {
  const normalizedEntries = Object.entries(row).map(([k, v]) => [normalizeKey(k), v] as const);
  for (const alias of aliases) {
    const target = normalizeKey(alias);
    const found = normalizedEntries.find(([k]) => k === target);
    if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== "") {
      return String(found[1]).trim();
    }
  }
  return "";
}

export function sanitizeImportPhoneMx(raw: string): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+52${digits}`;
  if (digits.startsWith("52") && digits.length === 12) return `+${digits}`;
  return `+${digits}`;
}

export function parseTireImportRows(
  rows: Array<Record<string, unknown>>
): BulkParseResult<ParsedTireImportRow> {
  const valid: ParsedTireImportRow[] = [];
  const errors: ImportRowError[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // +2 por encabezado en fila 1
    const marca = getField(raw, ["marca", "brand"]);
    const modelo = getField(raw, ["modelo", "modelo_llanta", "model"]);
    const ancho = Number(getField(raw, ["ancho", "width"]));
    const perfil = Number(getField(raw, ["perfil", "serie", "aspect"]));
    const rin = Number(getField(raw, ["rin", "rim", "diametro"]));
    const precio = Number(getField(raw, ["precio_venta", "precio", "price"]).replace(/[$,]/g, ""));
    const costo = Number(
      getField(raw, ["costo_adquisicion", "costo", "cost"]).replace(/[$,]/g, "") || "0"
    );
    const stock = Number(getField(raw, ["stock_actual", "stock", "existencia", "cantidad"]) || "0");
    const stockMin = Number(getField(raw, ["stock_minimo", "minimo"]) || "4");
    const indice = getField(raw, ["indice_carga_velocidad", "indice"]) || "91V";
    const terreno = getField(raw, ["tipo_terreno", "terreno"]) || "HT";
    const rack = getField(raw, ["ubicacion_rack", "rack", "ubicacion"]) || null;
    const dot = getField(raw, ["dot_anio", "dot"]) || null;

    if (!marca || !modelo) {
      errors.push({ rowNumber, reason: "Falta marca o modelo de llanta." });
      return;
    }
    if (!Number.isFinite(ancho) || ancho < 100 || !Number.isFinite(perfil) || perfil < 20 || !Number.isFinite(rin) || rin < 10) {
      errors.push({ rowNumber, reason: "Medida inválida (ancho/perfil/rin)." });
      return;
    }
    if (!Number.isFinite(precio) || precio <= 0) {
      errors.push({ rowNumber, reason: "Precio de venta debe ser mayor a 0." });
      return;
    }

    valid.push({
      marca,
      modelo_llanta: modelo,
      ancho,
      perfil,
      rin,
      indice_carga_velocidad: indice,
      tipo_terreno: terreno,
      precio_venta: Number(precio.toFixed(2)),
      costo_adquisicion: Number((Number.isFinite(costo) && costo >= 0 ? costo : 0).toFixed(2)),
      stock_actual: Math.max(0, Math.floor(Number.isFinite(stock) ? stock : 0)),
      stock_minimo: Math.max(0, Math.floor(Number.isFinite(stockMin) ? stockMin : 4)),
      ubicacion_rack: rack,
      dot_anio: dot,
    });
  });

  return { valid, errors };
}

export function parseClientImportRows(
  rows: Array<Record<string, unknown>>
): BulkParseResult<ParsedClientImportRow> {
  const valid: ParsedClientImportRow[] = [];
  const errors: ImportRowError[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const nombre = getField(raw, ["nombre", "nombre_completo", "cliente", "name"]);
    const rawPhone = getField(raw, ["telefono", "whatsapp", "celular", "phone"]);
    const telefono = sanitizeImportPhoneMx(rawPhone);
    const correo = getField(raw, ["correo", "email", "mail"]) || null;
    const rfc = getField(raw, ["rfc"]).toUpperCase() || null;

    if (!nombre) {
      errors.push({ rowNumber, reason: "Falta nombre del cliente." });
      return;
    }
    if (!telefono || telefono.length < 10) {
      errors.push({ rowNumber, reason: "Teléfono / WhatsApp inválido (mín. 10 dígitos)." });
      return;
    }

    valid.push({
      nombre,
      telefono,
      correo,
      rfc,
    });
  });

  return { valid, errors };
}

export function generateCsvTemplate(entity: ImportEntity): string {
  if (entity === "llantas") {
    return [
      "marca,modelo_llanta,ancho,perfil,rin,indice_carga_velocidad,tipo_terreno,precio_venta,costo_adquisicion,stock_actual,stock_minimo,ubicacion_rack,dot_anio",
      "Michelin,Primacy 4,205,55,16,91V,HT,2450,1720,8,4,RACK-A1,1225",
      "Pirelli,Cinturato P7,215,55,17,94W,HT,2690,1900,4,4,RACK-A2,2425",
    ].join("\n");
  }
  return [
    "nombre,telefono,correo,rfc",
    "Juan Francisco Pérez,6671234567,juan@email.com,",
    "Transportes del Pacífico SA,6679876543,facturas@tpacifico.mx,TPA200101ABC",
  ].join("\n");
}
