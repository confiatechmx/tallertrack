import { parseDateOnlyLocal } from "@/lib/dateMx";

export type AgingBucket = "VIGENTE" | "POR_VENCER" | "VENCIDO_1_15" | "VENCIDO_MAS_15";

export interface CxcOrderInput {
  ordenId: string;
  folio: number;
  clienteId: string;
  clienteNombre: string;
  clienteTelefono?: string | null;
  vehiculoLabel: string;
  fechaIngreso: string;
  saldoPendiente: number;
  diasCreditoCliente?: number | null;
  limiteCreditoCliente?: number | null;
  creditoHabilitado?: boolean;
}

export interface CxcEvaluatedOrder extends CxcOrderInput {
  diasTranscurridos: number;
  diasCreditoEfectivos: number;
  diasVencidos: number;
  bucket: AgingBucket;
}

export interface CxcClientGroup {
  clienteId: string;
  clienteNombre: string;
  clienteTelefono?: string | null;
  creditoHabilitado: boolean;
  limiteCredito: number;
  diasCredito: number;
  saldoTotal: number;
  saldoVencido: number;
  utilizacionPct: number;
  excedeLimite: boolean;
  ordenes: CxcEvaluatedOrder[];
}

export interface CxcAgingSummary {
  totalPorCobrar: number;
  totalVigente: number;
  totalPorVencer: number;
  totalVencido1a15: number;
  totalVencidoMas15: number;
  totalVencido: number;
  clientes: CxcClientGroup[];
}

export interface CxpCompraInput {
  id: string;
  proveedorId: string;
  proveedorNombre: string;
  folioTicket: string;
  descripcion: string;
  montoSaldoPendiente: number;
  fechaLimitePago?: string | null;
  fechaCompra: string;
}

export interface CxpAlertItem extends CxpCompraInput {
  diasParaVencer: number;
  severity: "VENCIDA" | "POR_VENCER" | "VIGENTE";
}

export interface CxpAlertsSummary {
  totalDeudaCxP: number;
  montoVencido: number;
  montoPorVencer: number;
  countVencidas: number;
  countPorVencer: number;
  alertasUrgentes: CxpAlertItem[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Classifies open customer receivables (CxC) into aging buckets and groups by client/fleet.
 */
export function computeCxcAging(
  orders: CxcOrderInput[],
  nowMs = Date.now()
): CxcAgingSummary {
  let totalVigente = 0;
  let totalPorVencer = 0;
  let totalVencido1a15 = 0;
  let totalVencidoMas15 = 0;

  const clientMap = new Map<string, CxcClientGroup>();

  for (const ord of orders || []) {
    const saldo = round2(Math.max(0, Number(ord.saldoPendiente) || 0));
    if (saldo <= 0) continue;

    const diasCredito = Math.max(0, Number(ord.diasCreditoCliente ?? 15));
    const fechaMs = new Date(ord.fechaIngreso).getTime();
    const diasTranscurridos = Number.isNaN(fechaMs)
      ? 0
      : Math.max(0, Math.floor((nowMs - fechaMs) / DAY_MS));
    const diasVencidos = diasTranscurridos - diasCredito;

    let bucket: AgingBucket = "VIGENTE";
    if (diasVencidos > 15) {
      bucket = "VENCIDO_MAS_15";
      totalVencidoMas15 += saldo;
    } else if (diasVencidos > 0) {
      bucket = "VENCIDO_1_15";
      totalVencido1a15 += saldo;
    } else if (diasVencidos >= -3) {
      bucket = "POR_VENCER";
      totalPorVencer += saldo;
    } else {
      bucket = "VIGENTE";
      totalVigente += saldo;
    }

    const evaluated: CxcEvaluatedOrder = {
      ...ord,
      saldoPendiente: saldo,
      diasTranscurridos,
      diasCreditoEfectivos: diasCredito,
      diasVencidos,
      bucket,
    };

    const existing = clientMap.get(ord.clienteId);
    if (!existing) {
      const limite = Math.max(0, Number(ord.limiteCreditoCliente || 0));
      clientMap.set(ord.clienteId, {
        clienteId: ord.clienteId,
        clienteNombre: ord.clienteNombre,
        clienteTelefono: ord.clienteTelefono,
        creditoHabilitado: Boolean(ord.creditoHabilitado),
        limiteCredito: limite,
        diasCredito,
        saldoTotal: saldo,
        saldoVencido: diasVencidos > 0 ? saldo : 0,
        utilizacionPct: limite > 0 ? round2((saldo / limite) * 100) : 0,
        excedeLimite: limite > 0 && saldo > limite,
        ordenes: [evaluated],
      });
    } else {
      existing.saldoTotal = round2(existing.saldoTotal + saldo);
      if (diasVencidos > 0) {
        existing.saldoVencido = round2(existing.saldoVencido + saldo);
      }
      existing.utilizacionPct =
        existing.limiteCredito > 0
          ? round2((existing.saldoTotal / existing.limiteCredito) * 100)
          : 0;
      existing.excedeLimite =
        existing.limiteCredito > 0 && existing.saldoTotal > existing.limiteCredito;
      existing.ordenes.push(evaluated);
    }
  }

  const clientes = Array.from(clientMap.values()).sort(
    (a, b) => b.saldoVencido - a.saldoVencido || b.saldoTotal - a.saldoTotal
  );

  totalVigente = round2(totalVigente);
  totalPorVencer = round2(totalPorVencer);
  totalVencido1a15 = round2(totalVencido1a15);
  totalVencidoMas15 = round2(totalVencidoMas15);
  const totalVencido = round2(totalVencido1a15 + totalVencidoMas15);
  const totalPorCobrar = round2(totalVigente + totalPorVencer + totalVencido);

  return {
    totalPorCobrar,
    totalVigente,
    totalPorVencer,
    totalVencido1a15,
    totalVencidoMas15,
    totalVencido,
    clientes,
  };
}

/**
 * Computes urgent Accounts Payable (CxP) alerts for overdue and soon-due supplier invoices.
 */
export function computeCxpAlerts(
  compras: CxpCompraInput[],
  nowMs = Date.now(),
  soonDaysThreshold = 5
): CxpAlertsSummary {
  let totalDeudaCxP = 0;
  let montoVencido = 0;
  let montoPorVencer = 0;
  let countVencidas = 0;
  let countPorVencer = 0;
  const alertasUrgentes: CxpAlertItem[] = [];

  for (const c of compras || []) {
    const saldo = round2(Math.max(0, Number(c.montoSaldoPendiente) || 0));
    if (saldo <= 0) continue;
    totalDeudaCxP += saldo;

    if (!c.fechaLimitePago) continue;
    const dueDate = parseDateOnlyLocal(c.fechaLimitePago);
    const dueEndMs = dueDate.getTime() + (DAY_MS - 1);
    if (Number.isNaN(dueEndMs)) continue;

    const diasParaVencer = Math.floor((dueEndMs - nowMs) / DAY_MS);

    if (diasParaVencer < 0) {
      montoVencido += saldo;
      countVencidas += 1;
      alertasUrgentes.push({
        ...c,
        montoSaldoPendiente: saldo,
        diasParaVencer,
        severity: "VENCIDA",
      });
    } else if (diasParaVencer <= soonDaysThreshold) {
      montoPorVencer += saldo;
      countPorVencer += 1;
      alertasUrgentes.push({
        ...c,
        montoSaldoPendiente: saldo,
        diasParaVencer,
        severity: "POR_VENCER",
      });
    }
  }

  alertasUrgentes.sort((a, b) => a.diasParaVencer - b.diasParaVencer);

  return {
    totalDeudaCxP: round2(totalDeudaCxP),
    montoVencido: round2(montoVencido),
    montoPorVencer: round2(montoPorVencer),
    countVencidas,
    countPorVencer,
    alertasUrgentes,
  };
}
