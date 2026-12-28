/**
 * Fuente única de verdad para el cálculo de totales de una Orden de Servicio.
 * Espejo exacto de la lógica SQL en `fn_registrar_pagos_orden_multi` y `fn_anular_pago_orden`.
 */

export interface OrderServiceLike {
  precio_cobrado?: number | string | null;
  cantidad?: number | string | null;
  estatus_aprobacion?: string | null;
  es_cortesia?: boolean | null;
}

export interface OrderPartLike {
  subtotal?: number | string | null;
  cantidad?: number | string | null;
  precio_unitario?: number | string | null;
  estatus_aprobacion?: string | null;
  es_cortesia?: boolean | null;
}

export interface OrderTireLike {
  subtotal?: number | string | null;
  cantidad?: number | string | null;
  precio_unitario?: number | string | null;
  estatus_aprobacion?: string | null;
  es_cortesia?: boolean | null;
}

export interface OrderTotalsResult {
  serviciosTotal: number;
  refaccionesTotal: number;
  llantasTotal: number;
  subtotalBruto: number;
  descuentoEfectivo: number;
  granTotal: number;
}

export function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function isOrderItemBillable(item: {
  estatus_aprobacion?: string | null;
  es_cortesia?: boolean | null;
}): boolean {
  if (item.es_cortesia) return false;
  const st = String(item.estatus_aprobacion || "").trim().toLowerCase();
  if (st === "diferido" || st === "rechazado") return false;
  return true;
}

export function calcularTotalesOrden(params: {
  servicios?: OrderServiceLike[] | null;
  refacciones?: OrderPartLike[] | null;
  llantas?: OrderTireLike[] | null;
  descuentoEfectivo?: number | string | null;
}): OrderTotalsResult {
  const serviciosTotal = round2(
    (params.servicios || []).reduce((acc, s) => {
      if (!isOrderItemBillable(s)) return acc;
      const qty = Math.max(1, Number(s.cantidad ?? 1) || 1);
      const unit = Number(s.precio_cobrado ?? 0) || 0;
      return acc + unit * qty;
    }, 0)
  );

  const refaccionesTotal = round2(
    (params.refacciones || []).reduce((acc, r) => {
      if (!isOrderItemBillable(r)) return acc;
      const sub =
        r.subtotal !== null && r.subtotal !== undefined
          ? Number(r.subtotal)
          : (Number(r.cantidad ?? 1) || 1) * (Number(r.precio_unitario ?? 0) || 0);
      return acc + (Number.isFinite(sub) ? sub : 0);
    }, 0)
  );

  const llantasTotal = round2(
    (params.llantas || []).reduce((acc, l) => {
      if (!isOrderItemBillable(l)) return acc;
      const sub =
        l.subtotal !== null && l.subtotal !== undefined
          ? Number(l.subtotal)
          : (Number(l.cantidad ?? 1) || 1) * (Number(l.precio_unitario ?? 0) || 0);
      return acc + (Number.isFinite(sub) ? sub : 0);
    }, 0)
  );

  const subtotalBruto = round2(serviciosTotal + refaccionesTotal + llantasTotal);
  const descuentoEfectivo = round2(Math.max(0, Number(params.descuentoEfectivo ?? 0) || 0));
  const granTotal = round2(Math.max(0, subtotalBruto - descuentoEfectivo));

  return {
    serviciosTotal,
    refaccionesTotal,
    llantasTotal,
    subtotalBruto,
    descuentoEfectivo,
    granTotal,
  };
}
