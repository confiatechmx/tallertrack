import type { BadgeVariant } from "@/components/ui/Badge";

export interface CategoriaProveedorConfig {
  id: "LLANTAS" | "SUSPENSION" | "TORNO_MAQUILA" | "OTROS";
  label: string;
  shortLabel: string;
  badgeVariant: BadgeVariant;
  defaultMesesGarantia: number;
}

export const CATEGORIAS_PROVEEDOR: CategoriaProveedorConfig[] = [
  {
    id: "LLANTAS",
    label: "Llantas y Neumáticos",
    shortLabel: "Llantas",
    badgeVariant: "info",
    defaultMesesGarantia: 12,
  },
  {
    id: "SUSPENSION",
    label: "Suspensión y Refacciones",
    shortLabel: "Suspensión",
    badgeVariant: "warning",
    defaultMesesGarantia: 3,
  },
  {
    id: "TORNO_MAQUILA",
    label: "Torno y Maquilas",
    shortLabel: "Torno / Maquila",
    badgeVariant: "secondary",
    defaultMesesGarantia: 1,
  },
  {
    id: "OTROS",
    label: "Otros Insumos y Servicios",
    shortLabel: "Otros Insumos",
    badgeVariant: "neutral",
    defaultMesesGarantia: 3,
  },
];

export function getCategoriaConfig(categoria?: string | null): CategoriaProveedorConfig {
  const key = (categoria || "SUSPENSION").toUpperCase();
  return (
    CATEGORIAS_PROVEEDOR.find((c) => c.id === key) ||
    CATEGORIAS_PROVEEDOR[3]
  );
}

/**
 * Formatea una fecha como YYYY-MM-DD usando la zona horaria local
 * (evita el desfase de toISOString() en horarios vespertinos).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateOnly(dateStr: string): Date {
  const clean = dateStr.slice(0, 10);
  const [y, m, d] = clean.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date(dateStr);
  return new Date(y, m - 1, d);
}

export function addDaysLocal(dateStr: string, days: number): string {
  const dt = parseDateOnly(dateStr);
  dt.setDate(dt.getDate() + days);
  return getLocalDateString(dt);
}

export function addMonthsLocal(dateStr: string, months: number): string {
  const dt = parseDateOnly(dateStr);
  const origDay = dt.getDate();
  dt.setMonth(dt.getMonth() + months);
  // Ajuste si el mes destino tiene menos días (ej. 31 ene + 1 mes -> 28 feb)
  if (dt.getDate() < origDay) {
    dt.setDate(0);
  }
  return getLocalDateString(dt);
}

export type EstadoVencimientoTipo =
  | "CANCELADO"
  | "LIQUIDADO"
  | "SIN_FECHA"
  | "VENCIDO"
  | "VENCE_HOY"
  | "POR_VENCER"
  | "AL_CORRIENTE";

export interface EstadoVencimientoResult {
  estado: EstadoVencimientoTipo;
  diasDiferencia: number;
  label: string;
}

const MS_PER_DAY = 86_400_000;

export function calcularEstadoVencimiento(
  fechaLimite: string | null | undefined,
  saldoPendiente: number,
  estatusPago?: string | null,
  hoyStr: string = getLocalDateString()
): EstadoVencimientoResult {
  if ((estatusPago || "").toUpperCase() === "CANCELADO") {
    return { estado: "CANCELADO", diasDiferencia: 0, label: "Cancelado" };
  }
  if (Number(saldoPendiente || 0) <= 0 || (estatusPago || "").toUpperCase() === "PAGADO") {
    return { estado: "LIQUIDADO", diasDiferencia: 0, label: "Liquidado" };
  }
  if (!fechaLimite) {
    return { estado: "SIN_FECHA", diasDiferencia: 0, label: "Sin fecha límite" };
  }

  const hoyDt = parseDateOnly(hoyStr);
  const limDt = parseDateOnly(fechaLimite);
  const diffDays = Math.round((limDt.getTime() - hoyDt.getTime()) / MS_PER_DAY);

  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return {
      estado: "VENCIDO",
      diasDiferencia: diffDays,
      label: `Vencido hace ${abs}d`,
    };
  }
  if (diffDays === 0) {
    return { estado: "VENCE_HOY", diasDiferencia: 0, label: "Vence hoy" };
  }
  if (diffDays <= 7) {
    return {
      estado: "POR_VENCER",
      diasDiferencia: diffDays,
      label: `Vence en ${diffDays}d`,
    };
  }
  return {
    estado: "AL_CORRIENTE",
    diasDiferencia: diffDays,
    label: `En ${diffDays}d`,
  };
}

export interface CompraParaCalculo {
  id: string;
  proveedor_id?: string;
  folio_ticket_nota: string;
  descripcion: string;
  monto_costo: number;
  monto_pagado?: number;
  monto_saldo_pendiente: number;
  fuente_pago: string;
  estatus_pago: string;
  fecha_compra: string;
  fecha_limite_pago?: string | null;
  created_at?: string;
}

export interface AntiguedadSaldosResumen {
  totalPendiente: number;
  alCorriente: number;
  vencido1a15: number;
  vencido16a30: number;
  vencidoMas30: number;
  montoVencido: number;
  montoPorVencer: number;
  conteoVencidas: number;
  conteoPorVencer: number;
}

export function calcularAntiguedadSaldos<T extends CompraParaCalculo>(
  compras: T[],
  hoyStr: string = getLocalDateString()
): AntiguedadSaldosResumen {
  const res: AntiguedadSaldosResumen = {
    totalPendiente: 0,
    alCorriente: 0,
    vencido1a15: 0,
    vencido16a30: 0,
    vencidoMas30: 0,
    montoVencido: 0,
    montoPorVencer: 0,
    conteoVencidas: 0,
    conteoPorVencer: 0,
  };

  for (const c of compras) {
    if ((c.estatus_pago || "").toUpperCase() === "CANCELADO") continue;
    const saldo = Number(c.monto_saldo_pendiente || 0);
    if (saldo <= 0) continue;

    res.totalPendiente += saldo;
    const v = calcularEstadoVencimiento(c.fecha_limite_pago, saldo, c.estatus_pago, hoyStr);

    if (v.estado === "VENCIDO") {
      const diasVencido = Math.abs(v.diasDiferencia);
      res.montoVencido += saldo;
      res.conteoVencidas += 1;
      if (diasVencido <= 15) {
        res.vencido1a15 += saldo;
      } else if (diasVencido <= 30) {
        res.vencido16a30 += saldo;
      } else {
        res.vencidoMas30 += saldo;
      }
    } else {
      res.alCorriente += saldo;
      if (v.estado === "VENCE_HOY" || v.estado === "POR_VENCER") {
        res.montoPorVencer += saldo;
        res.conteoPorVencer += 1;
      }
    }
  }

  res.totalPendiente = Number(res.totalPendiente.toFixed(2));
  res.alCorriente = Number(res.alCorriente.toFixed(2));
  res.vencido1a15 = Number(res.vencido1a15.toFixed(2));
  res.vencido16a30 = Number(res.vencido16a30.toFixed(2));
  res.vencidoMas30 = Number(res.vencidoMas30.toFixed(2));
  res.montoVencido = Number(res.montoVencido.toFixed(2));
  res.montoPorVencer = Number(res.montoPorVencer.toFixed(2));

  return res;
}

/**
 * Ordena las compras en orden FIFO real: primero fecha límite más antigua
 * (vencidas antes), luego fecha de compra más antigua y created_at ascendente.
 */
export function ordenarComprasFIFO<
  T extends { fecha_limite_pago?: string | null; fecha_compra: string; created_at?: string }
>(compras: T[]): T[] {
  return [...compras].sort((a, b) => {
    const limA = a.fecha_limite_pago || "9999-12-31";
    const limB = b.fecha_limite_pago || "9999-12-31";
    if (limA !== limB) return limA.localeCompare(limB);

    const compA = a.fecha_compra || "9999-12-31";
    const compB = b.fecha_compra || "9999-12-31";
    if (compA !== compB) return compA.localeCompare(compB);

    const crA = a.created_at || "";
    const crB = b.created_at || "";
    return crA.localeCompare(crB);
  });
}

export interface AbonoParaKardex {
  id: string;
  compra_id?: string | null;
  monto: number;
  metodo_pago: string;
  referencia?: string | null;
  comprobante_url?: string | null;
  fecha_abono: string;
  compra?: {
    id?: string;
    folio_ticket_nota?: string;
    descripcion?: string;
  } | null;
}

export interface KardexMovimiento {
  id: string;
  tipo: "CARGO" | "ABONO";
  fechaOrden: string;
  fechaDisplay: string;
  folioOReferencia: string;
  concepto: string;
  fechaLimitePago?: string | null;
  cargo: number;
  abono: number;
  saldoAcumulado: number;
  compraId?: string;
  comprobanteUrl?: string | null;
  estatusPago?: string;
}

export interface KardexResumen {
  movimientos: KardexMovimiento[];
  totalCargosCredito: number;
  totalAbonos: number;
  saldoCalculado: number;
  totalComprasContado: number;
}

/**
 * Construye un Kardex cronológico unificado de cargos a crédito y abonos,
 * calculando el saldo corriente acumulado en cada movimiento.
 */
export function construirKardexProveedor<T extends CompraParaCalculo>(
  compras: T[],
  abonos: AbonoParaKardex[]
): KardexResumen {
  interface RawEvent {
    id: string;
    tipo: "CARGO" | "ABONO";
    sortTs: number;
    tieOrder: number;
    fechaOrden: string;
    fechaDisplay: string;
    folioOReferencia: string;
    concepto: string;
    fechaLimitePago?: string | null;
    cargo: number;
    abono: number;
    compraId?: string;
    comprobanteUrl?: string | null;
    estatusPago?: string;
  }

  const events: RawEvent[] = [];
  let totalCargosCredito = 0;
  let totalAbonos = 0;
  let totalComprasContado = 0;

  for (const c of compras) {
    if ((c.estatus_pago || "").toUpperCase() === "CANCELADO") continue;
    const monto = Number(c.monto_costo || 0);
    if (c.fuente_pago === "CREDITO_PENDIENTE") {
      totalCargosCredito += monto;
      const fechaIso = c.created_at || `${c.fecha_compra}T09:00:00`;
      const ts = new Date(fechaIso).getTime() || parseDateOnly(c.fecha_compra).getTime();
      events.push({
        id: `cargo-${c.id}`,
        tipo: "CARGO",
        sortTs: ts,
        tieOrder: 0, // cargos antes que abonos el mismo instante
        fechaOrden: c.fecha_compra,
        fechaDisplay: c.fecha_compra,
        folioOReferencia: `#${c.folio_ticket_nota}`,
        concepto: c.descripcion,
        fechaLimitePago: c.fecha_limite_pago,
        cargo: Number(monto.toFixed(2)),
        abono: 0,
        compraId: c.id,
        estatusPago: c.estatus_pago,
      });
    } else {
      totalComprasContado += monto;
    }
  }

  for (const a of abonos) {
    const monto = Number(a.monto || 0);
    totalAbonos += monto;
    const dt = new Date(a.fecha_abono);
    const fechaSolo = Number.isNaN(dt.getTime())
      ? String(a.fecha_abono).slice(0, 10)
      : getLocalDateString(dt);
    const ts = Number.isNaN(dt.getTime()) ? parseDateOnly(fechaSolo).getTime() : dt.getTime();
    const ticketTag = a.compra?.folio_ticket_nota
      ? `Aplicado a #${a.compra.folio_ticket_nota}`
      : "Abono a cuenta corriente";

    events.push({
      id: `abono-${a.id}`,
      tipo: "ABONO",
      sortTs: ts,
      tieOrder: 1,
      fechaOrden: fechaSolo,
      fechaDisplay: fechaSolo,
      folioOReferencia: a.referencia || "S/R",
      concepto: `${a.metodo_pago.replace(/_/g, " ")} • ${ticketTag}`,
      cargo: 0,
      abono: Number(monto.toFixed(2)),
      compraId: a.compra_id || undefined,
      comprobanteUrl: a.comprobante_url || null,
    });
  }

  events.sort((a, b) => {
    if (a.sortTs !== b.sortTs) return a.sortTs - b.sortTs;
    return a.tieOrder - b.tieOrder;
  });

  let saldo = 0;
  const movimientos: KardexMovimiento[] = events.map((ev) => {
    saldo = Number((saldo + ev.cargo - ev.abono).toFixed(2));
    return {
      id: ev.id,
      tipo: ev.tipo,
      fechaOrden: ev.fechaOrden,
      fechaDisplay: ev.fechaDisplay,
      folioOReferencia: ev.folioOReferencia,
      concepto: ev.concepto,
      fechaLimitePago: ev.fechaLimitePago,
      cargo: ev.cargo,
      abono: ev.abono,
      saldoAcumulado: saldo,
      compraId: ev.compraId,
      comprobanteUrl: ev.comprobanteUrl,
      estatusPago: ev.estatusPago,
    };
  });

  return {
    movimientos,
    totalCargosCredito: Number(totalCargosCredito.toFixed(2)),
    totalAbonos: Number(totalAbonos.toFixed(2)),
    saldoCalculado: Math.max(0, Number((totalCargosCredito - totalAbonos).toFixed(2))),
    totalComprasContado: Number(totalComprasContado.toFixed(2)),
  };
}

export function construirMensajeWhatsAppConciliacion(params: {
  empresaNombre: string;
  proveedorNombre: string;
  saldoDeudor: number;
  comprasPendientes: Array<{
    folio_ticket_nota: string;
    fecha_compra: string;
    fecha_limite_pago?: string | null;
    monto_saldo_pendiente: number;
  }>;
  aging?: AntiguedadSaldosResumen;
}): string {
  const { empresaNombre, proveedorNombre, saldoDeudor, comprasPendientes, aging } = params;
  const fmt = (n: number) =>
    `$${Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;

  const lineas = [
    `Hola *${proveedorNombre}*, te saludamos de *${empresaNombre}* para conciliar nuestro estado de cuenta.`,
    ``,
    `Saldo pendiente total: *${fmt(saldoDeudor)} MXN*`,
  ];

  if (aging && aging.montoVencido > 0) {
    lineas.push(`Saldo vencido (${aging.conteoVencidas} nota(s)): *${fmt(aging.montoVencido)} MXN*`);
  }

  if (comprasPendientes.length > 0) {
    lineas.push(``, `Detalle de notas pendientes (${comprasPendientes.length}):`);
    const top = ordenarComprasFIFO(comprasPendientes).slice(0, 10);

    for (const c of top) {
      const vence = c.fecha_limite_pago ? ` (Vence ${c.fecha_limite_pago})` : "";
      lineas.push(`• Nota #${c.folio_ticket_nota} [${c.fecha_compra}]${vence}: ${fmt(c.monto_saldo_pendiente)}`);
    }
    if (comprasPendientes.length > 10) {
      lineas.push(`... y ${comprasPendientes.length - 10} nota(s) más.`);
    }
  }

  lineas.push(``, `¿Nos confirmas si los saldos coinciden o si hay algún complemento/nota pendiente? Gracias.`);
  return lineas.join("\n");
}
