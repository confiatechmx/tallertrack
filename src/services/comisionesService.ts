import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import {
  calculateMechanicSettlement,
  type MechanicSettlementCalculation,
  type PendingGarantiaDeductionItem,
  type PendingServiceCommissionItem,
} from "@/lib/comisionesEngine";
import { auditLogService } from "@/services/auditLogService";
import { ConcurrencyService } from "@/services/concurrencyService";

function toLocalDayBounds(inicioYmd: string, finYmd: string): { startIso: string; endIso: string } {
  const [sy, sm, sd] = inicioYmd.split("-").map(Number);
  const [ey, em, ed] = finYmd.split("-").map(Number);
  const start = new Date(sy, (sm || 1) - 1, sd || 1, 0, 0, 0, 0);
  const end = new Date(ey, (em || 1) - 1, ed || 1, 23, 59, 59, 999);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export type LiquidacionComision = Database["public"]["Tables"]["liquidaciones_comisiones"]["Row"];

export interface EmpleadoLiquidacionResumen {
  empleadoId: string;
  nombre: string;
  rol: string;
  comisionPorcentaje: number;
  calculo: MechanicSettlementCalculation;
}

export const ComisionesService = {
  async cargarPendientesLiquidacion(
    empresaId: string,
    periodoInicio: string,
    periodoFin: string
  ): Promise<{ data: EmpleadoLiquidacionResumen[]; error: string | null }> {
    try {
      const supabase = createClient();
      const { startIso, endIso } = toLocalDayBounds(periodoInicio, periodoFin);

      const [empRes, ordRes, garRes, settledRes] = await Promise.all([
        supabase
          .from("empleados")
          .select("id, nombre, rol, comision_porcentaje")
          .eq("empresa_id", empresaId)
          .eq("activo", true)
          .order("nombre", { ascending: true }),
        supabase
          .from("ordenes_servicio")
          .select(
            `id, folio, mecanico_id, estado, estatus_pago, fecha_ingreso,
             orden_servicio_servicios ( id, cantidad, precio_cobrado, comision_porcentaje, concepto_personalizado, mecanico_id, es_cortesia, estatus_aprobacion, servicios_taller ( nombre ) )`
          )
          .eq("empresa_id", empresaId)
          .eq("estatus_pago", "Pagado")
          .neq("estado", "Cancelado")
          .or("es_garantia.eq.false,causa_garantia.eq.NO_PROCEDE")
          .gte("fecha_ingreso", startIso)
          .lte("fecha_ingreso", endIso),
        supabase
          .from("ordenes_servicio")
          .select(
            "id, folio, mecanico_responsable_garantia_id, notas_garantia, descuento_comision_garantia_mxn, fecha_ingreso"
          )
          .eq("empresa_id", empresaId)
          .eq("es_garantia", true)
          .eq("causa_garantia", "ERROR_INSTALACION")
          .gt("descuento_comision_garantia_mxn", 0)
          .gte("fecha_ingreso", startIso)
          .lte("fecha_ingreso", endIso),
        supabase
          .from("liquidacion_comision_items")
          .select("tipo, orden_servicio_id, orden_servicio_servicio_id")
          .eq("empresa_id", empresaId),
      ]);

      const queryErr = empRes.error || ordRes.error || garRes.error || settledRes.error;
      if (queryErr) return { data: [], error: queryErr.message };

      const alreadySettledServiceIds = new Set<string>();
      const alreadySettledGarantiaOrderIds = new Set<string>();
      for (const row of settledRes.data || []) {
        if (row.orden_servicio_servicio_id) {
          alreadySettledServiceIds.add(row.orden_servicio_servicio_id);
        }
        if (row.tipo === "DESCUENTO_GARANTIA" && row.orden_servicio_id) {
          alreadySettledGarantiaOrderIds.add(row.orden_servicio_id);
        }
      }

      const empleados = empRes.data || [];
      const serviciosByEmp = new Map<string, PendingServiceCommissionItem[]>();
      const garantiasByEmp = new Map<string, PendingGarantiaDeductionItem[]>();
      const empRateMap = new Map<string, number>();

      for (const emp of empleados) {
        serviciosByEmp.set(emp.id, []);
        garantiasByEmp.set(emp.id, []);
        empRateMap.set(emp.id, Number(emp.comision_porcentaje ?? 25));
      }

      for (const ord of (ordRes.data || []) as any[]) {
        for (const srv of ord.orden_servicio_servicios || []) {
          if (
            srv.es_cortesia ||
            srv.estatus_aprobacion === "Diferido" ||
            srv.estatus_aprobacion === "Rechazado"
          ) {
            continue;
          }
          const targetEmpId = srv.mecanico_id || ord.mecanico_id;
          if (!targetEmpId || !serviciosByEmp.has(targetEmpId)) continue;

          const qty = Math.max(1, Number(srv.cantidad || 1));
          const montoMO = Math.round(Number(srv.precio_cobrado || 0) * qty * 100) / 100;
          const pct = Number(srv.comision_porcentaje ?? empRateMap.get(targetEmpId) ?? 25);
          const comisionMxn = Math.round(montoMO * (pct / 100) * 100) / 100;

          if (comisionMxn > 0) {
            serviciosByEmp.get(targetEmpId)!.push({
              servicioRowId: srv.id,
              ordenId: ord.id,
              folio: Number(ord.folio || 0),
              descripcion:
                srv.concepto_personalizado ||
                srv.servicios_taller?.nombre ||
                "Mano de obra",
              montoManoObra: montoMO,
              porcentajeComision: pct,
              comisionMxn,
            });
          }
        }
      }

      for (const gar of garRes.data || []) {
        const empId = gar.mecanico_responsable_garantia_id;
        if (!empId || !garantiasByEmp.has(empId)) continue;
        garantiasByEmp.get(empId)!.push({
          ordenGarantiaId: gar.id,
          folio: Number(gar.folio || 0),
          motivo: gar.notas_garantia || "Retrabajo / Error de instalación",
          descuentoMxn: Number(gar.descuento_comision_garantia_mxn || 0),
        });
      }

      const result: EmpleadoLiquidacionResumen[] = empleados.map((emp) => {
        const calculo = calculateMechanicSettlement({
          servicios: serviciosByEmp.get(emp.id) || [],
          garantias: garantiasByEmp.get(emp.id) || [],
          alreadySettledServiceIds,
          alreadySettledGarantiaOrderIds,
        });
        return {
          empleadoId: emp.id,
          nombre: emp.nombre,
          rol: emp.rol || "Mecánico",
          comisionPorcentaje: Number(emp.comision_porcentaje ?? 25),
          calculo,
        };
      });

      return { data: result, error: null };
    } catch (err: unknown) {
      return {
        data: [],
        error: err instanceof Error ? err.message : "Error cargando comisiones pendientes.",
      };
    }
  },

  async registrarLiquidacion(params: {
    empresaId: string;
    sucursalId?: string | null;
    usuarioId?: string | null;
    empleadoId: string;
    empleadoNombre: string;
    periodoInicio: string;
    periodoFin: string;
    calculo: MechanicSettlementCalculation;
    metodoPago: "EFECTIVO_CAJA" | "TRANSFERENCIA" | "OTRO";
    registrarEnCajaChica: boolean;
    notas?: string | null;
  }): Promise<{ liquidacion: LiquidacionComision | null; error: string | null }> {
    const supabase = createClient();

    if (
      params.calculo.serviciosIncluidos.length === 0 &&
      params.calculo.garantiasIncluidas.length === 0 &&
      params.calculo.totalBonosExtra <= 0
    ) {
      return { liquidacion: null, error: "No hay partidas pendientes por liquidar." };
    }

    // 1. Insertar encabezado de liquidación PRIMERO (protegido por RLS is_tenant_admin; evita egresos huérfanos en caja)
    const { data: liq, error: liqErr } = await supabase
      .from("liquidaciones_comisiones")
      .insert({
        empresa_id: params.empresaId,
        sucursal_id: params.sucursalId || null,
        empleado_id: params.empleadoId,
        empleado_nombre: params.empleadoNombre,
        periodo_inicio: params.periodoInicio,
        periodo_fin: params.periodoFin,
        total_mano_obra: params.calculo.totalManoObra,
        total_comision_bruta: params.calculo.totalComisionBruta,
        total_descuentos_garantia: params.calculo.totalDescuentosGarantia,
        total_bonos_extra: params.calculo.totalBonosExtra,
        total_neto_pagar: params.calculo.totalNetoPagar,
        metodo_pago: params.metodoPago,
        caja_movimiento_id: null,
        estatus: "PAGADA",
        notas: params.notas?.trim() || null,
        created_by: params.usuarioId || null,
      })
      .select()
      .single();

    if (liqErr || !liq) {
      return {
        liquidacion: null,
        error: liqErr?.message || "No se pudo guardar la liquidación (verifica permisos de administrador).",
      };
    }

    // 2. Insertar detalle de partidas (protegido por índices UNIQUE parciales contra doble pago)
    const itemsPayload: Database["public"]["Tables"]["liquidacion_comision_items"]["Insert"][] = [
      ...params.calculo.serviciosIncluidos.map((s) => ({
        empresa_id: params.empresaId,
        liquidacion_id: liq.id,
        tipo: "SERVICIO" as const,
        orden_servicio_id: s.ordenId,
        orden_servicio_servicio_id: s.servicioRowId,
        descripcion: `OS #${1000 + s.folio} · ${s.descripcion}`,
        monto_base: s.montoManoObra,
        porcentaje: s.porcentajeComision,
        monto_comision: s.comisionMxn,
      })),
      ...params.calculo.garantiasIncluidas.map((g) => ({
        empresa_id: params.empresaId,
        liquidacion_id: liq.id,
        tipo: "DESCUENTO_GARANTIA" as const,
        orden_servicio_id: g.ordenGarantiaId,
        orden_servicio_servicio_id: null,
        descripcion: `Ajuste Garantía OS #${1000 + g.folio} · ${g.motivo}`,
        monto_base: g.descuentoMxn,
        porcentaje: 100,
        monto_comision: -g.descuentoMxn,
      })),
    ];

    if (params.calculo.totalBonosExtra > 0) {
      itemsPayload.push({
        empresa_id: params.empresaId,
        liquidacion_id: liq.id,
        tipo: "BONO",
        orden_servicio_id: null,
        orden_servicio_servicio_id: null,
        descripcion: "Bono adicional / Productividad",
        monto_base: params.calculo.totalBonosExtra,
        porcentaje: 100,
        monto_comision: params.calculo.totalBonosExtra,
      });
    }

    if (itemsPayload.length > 0) {
      const { error: itemsErr } = await supabase
        .from("liquidacion_comision_items")
        .insert(itemsPayload);
      if (itemsErr) {
        await supabase.from("liquidaciones_comisiones").delete().eq("id", liq.id);
        return {
          liquidacion: null,
          error:
            itemsErr.code === "23505"
              ? "Alguna de estas partidas ya fue liquidada previamente."
              : itemsErr.message,
        };
      }
    }

    // 3. Si paga desde Efectivo Caja Chica, registrar egreso atómico en Fondo Operativo F1 (actualiza caja_fondos y Corte Z)
    if (
      params.metodoPago === "EFECTIVO_CAJA" &&
      params.registrarEnCajaChica &&
      params.calculo.totalNetoPagar > 0
    ) {
      let turnoQuery = supabase
        .from("caja_turnos")
        .select("id")
        .eq("empresa_id", params.empresaId)
        .eq("estado", "ABIERTO");
      let fondoQuery = supabase
        .from("caja_fondos")
        .select("id")
        .eq("empresa_id", params.empresaId)
        .eq("tipo", "OPERATIVO");
      if (params.sucursalId) {
        turnoQuery = turnoQuery.eq("sucursal_id", params.sucursalId);
        fondoQuery = fondoQuery.eq("sucursal_id", params.sucursalId);
      }
      const [{ data: turnoAbierto }, { data: fondoF1 }] = await Promise.all([
        turnoQuery.order("fecha_apertura", { ascending: false }).limit(1).maybeSingle(),
        fondoQuery.limit(1).maybeSingle(),
      ]);

      const movRes = await ConcurrencyService.registrarMovimientoCaja({
        sucursalId: params.sucursalId || null,
        cajaTurnoId: turnoAbierto?.id || undefined,
        cajaFondoId: fondoF1?.id || undefined,
        tipo: "Retiro Administrativo",
        concepto: `Liquidación comisiones ${params.empleadoNombre} (${params.periodoInicio} a ${params.periodoFin})`,
        monto: params.calculo.totalNetoPagar,
        metodo: "Efectivo",
        responsable: params.empleadoNombre,
        idempotencyKey: `liq_comision_${liq.id}`,
      });

      if (!movRes.success) {
        return {
          liquidacion: liq,
          error: `Liquidación guardada, pero falló el egreso en Caja Chica: ${movRes.message || "Error de caja"}. Regístralo manualmente para cuadrar Corte Z.`,
        };
      }

      if (movRes.id) {
        await supabase
          .from("liquidaciones_comisiones")
          .update({ caja_movimiento_id: movRes.id })
          .eq("id", liq.id);
      }
    }

    auditLogService
      .logCustomEvent({
        entityType: "liquidaciones_comisiones",
        entityId: liq.id,
        action: "CREATE",
        severity: "INFO",
        summary: `Liquidación de comisiones pagada a ${params.empleadoNombre}: $${params.calculo.totalNetoPagar.toLocaleString("es-MX")} MXN (${params.metodoPago})`,
      })
      .catch(() => {});

    return { liquidacion: liq, error: null };
  },

  async listarHistorialLiquidaciones(
    empresaId: string,
    limit = 20
  ): Promise<LiquidacionComision[]> {
    const supabase = createClient();
    const { data } = await supabase
      .from("liquidaciones_comisiones")
      .select("*")
      .eq("empresa_id", empresaId)
      .order("created_at", { ascending: false })
      .limit(limit);
    return data || [];
  },
};
