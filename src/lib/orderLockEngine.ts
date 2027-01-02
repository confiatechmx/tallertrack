export type OrderLockLevel = "OPEN" | "PARTIAL_LOCK" | "LOCKED";

export interface OrderLockState {
  level: OrderLockLevel;
  canAddItems: boolean;
  canModifyOrDeleteItems: boolean;
  canDeferItems: boolean;
  canToggleCortesia: boolean;
  canDeleteTickets: boolean;
  canReturnBuyout: boolean;
  canOpenWarranty: boolean;
  canAdminReopen: boolean;
  lockReason: string | null;
}

/**
 * Determina el nivel de bloqueo financiero estructural de una Orden de Servicio:
 * - OPEN: sin pagos ni CFDI → 100% editable.
 * - PARTIAL_LOCK: con abono parcial → permite agregar partidas y cobrar saldo; bloquea posponer, cortesías o bajar el total debajo de lo pagado.
 * - LOCKED: pagada, entregada, cancelada o con CFDI vigente → solo lectura financiera (salvo reapertura auditada por Admin sin CFDI vigente).
 */
export function evaluateOrderLockState(params: {
  estado?: string | null;
  estatusPago?: string | null;
  totalPagado?: number;
  hasActiveCfdi?: boolean;
  isAdminReopened?: boolean;
  isAdmin?: boolean;
}): OrderLockState {
  const estado = String(params.estado || "").trim();
  const estatusPago = String(params.estatusPago || "").trim();
  const totalPagado = Number(params.totalPagado || 0);
  const hasActiveCfdi = Boolean(params.hasActiveCfdi);
  const isAdminReopened = Boolean(params.isAdminReopened);
  const isAdmin = Boolean(params.isAdmin);

  if (estado === "Cancelado") {
    return {
      level: "LOCKED",
      canAddItems: false,
      canModifyOrDeleteItems: false,
      canDeferItems: false,
      canToggleCortesia: false,
      canDeleteTickets: false,
      canReturnBuyout: false,
      canOpenWarranty: false,
      canAdminReopen: false,
      lockReason: "Orden cancelada. Solo lectura histórica.",
    };
  }

  if (hasActiveCfdi) {
    return {
      level: "LOCKED",
      canAddItems: false,
      canModifyOrDeleteItems: false,
      canDeferItems: false,
      canToggleCortesia: false,
      canDeleteTickets: false,
      canReturnBuyout: false,
      canOpenWarranty: true,
      canAdminReopen: false,
      lockReason:
        "Orden con factura CFDI 4.0 vigente. Para modificar partidas primero cancela el CFDI.",
    };
  }

  const isFinanciallyClosed = estatusPago === "Pagado" || estado === "Entregado";
  if (isFinanciallyClosed && !isAdminReopened) {
    return {
      level: "LOCKED",
      canAddItems: false,
      canModifyOrDeleteItems: false,
      canDeferItems: false,
      canToggleCortesia: false,
      canDeleteTickets: false,
      canReturnBuyout: false,
      canOpenWarranty: true,
      canAdminReopen: isAdmin,
      lockReason:
        estatusPago === "Pagado"
          ? "Orden liquidada (solo lectura financiera). Para seguimiento post-venta usa Garantía / Retrabajo."
          : "Orden marcada como Entregada (solo lectura financiera).",
    };
  }

  const hasPartialPayment =
    estatusPago === "Parcial" || (totalPagado > 0.01 && !isFinanciallyClosed);
  if (hasPartialPayment) {
    return {
      level: "PARTIAL_LOCK",
      canAddItems: true,
      canModifyOrDeleteItems: false,
      canDeferItems: false,
      canToggleCortesia: false,
      canDeleteTickets: true,
      canReturnBuyout: false,
      canOpenWarranty: false,
      canAdminReopen: false,
      lockReason:
        "Orden con abono registrado: puedes agregar partidas y cobrar el saldo, pero no posponer ni eliminar partidas ya cubiertas.",
    };
  }

  return {
    level: "OPEN",
    canAddItems: true,
    canModifyOrDeleteItems: true,
    canDeferItems: true,
    canToggleCortesia: true,
    canDeleteTickets: true,
    canReturnBuyout: true,
    canOpenWarranty: false,
    canAdminReopen: false,
    lockReason: null,
  };
}

/**
 * Verifica si una reducción de importe dejaría el total de la orden por debajo de lo ya pagado.
 */
export function wouldDropTotalBelowPaid(
  currentGrandTotal: number,
  reductionAmount: number,
  totalPagado: number
): boolean {
  if (totalPagado <= 0.01) return false;
  return currentGrandTotal - reductionAmount < totalPagado - 0.01;
}
