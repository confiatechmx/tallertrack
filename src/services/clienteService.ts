import { createClient } from "@/lib/supabase/client";
import { auditLogService } from "@/services/auditLogService";
import type {
  DeleteBlockerItem,
  DeleteCheckResult,
  DeleteExecutionResult,
} from "@/types/deletion";

type SupabaseClientLike = ReturnType<typeof createClient>;

interface VehiculoResumen {
  id: string;
  marca: string;
  modelo: string;
  placas: string | null;
}

function formatVehiculoLabel(v: VehiculoResumen): string {
  const base = `${v.marca} ${v.modelo}`.trim();
  return v.placas ? `${base} (${v.placas})` : base;
}

export const ClienteService = {
  /**
   * Verifica todas las dependencias históricas y operativas de un cliente antes de eliminarlo.
   * Falla de forma segura (canDelete: false) si ocurre cualquier error de consulta.
   */
  async verificarEliminacionCliente(
    clienteId: string,
    empresaId?: string,
    client?: SupabaseClientLike
  ): Promise<DeleteCheckResult> {
    const supabase = client ?? createClient();

    try {
      let clienteQuery = supabase
        .from("clientes")
        .select("id, es_sistema")
        .eq("id", clienteId);
      if (empresaId) {
        clienteQuery = clienteQuery.eq("empresa_id", empresaId);
      }

      let vehQuery = supabase
        .from("vehiculos")
        .select("id, marca, modelo, placas")
        .eq("cliente_id", clienteId);

      if (empresaId) {
        vehQuery = vehQuery.eq("empresa_id", empresaId);
      }

      const [{ data: cliData, error: cliError }, { data: vehData, error: vehError }] =
        await Promise.all([clienteQuery.maybeSingle(), vehQuery]);

      if (cliError) {
        console.error("Error al verificar datos del cliente:", cliError);
        return {
          canDelete: false,
          blockers: [],
          error: "No se pudieron verificar los datos del cliente.",
        };
      }

      if (vehError) {
        console.error("Error al verificar vehículos del cliente:", vehError);
        return {
          canDelete: false,
          blockers: [],
          error: "No se pudieron verificar los vehículos asociados del cliente.",
        };
      }

      if ((cliData as any)?.es_sistema) {
        return {
          canDelete: false,
          blockers: [
            {
              key: "cliente_sistema",
              label: "Cliente base del sistema (Público en general)",
              detail:
                "Este expediente es permanente para ventas de mostrador y está protegido contra eliminación.",
            },
          ],
          warnings: [],
          error: null,
        };
      }

      const vehiculos = (vehData || []) as VehiculoResumen[];
      const vehIds = vehiculos.map((v) => v.id);

      let ordenesQuery =
        vehIds.length > 0
          ? supabase
              .from("ordenes_servicio")
              .select("id", { count: "exact", head: true })
              .in("vehiculo_id", vehIds)
          : null;
      if (ordenesQuery && empresaId) {
        ordenesQuery = ordenesQuery.eq("empresa_id", empresaId);
      }

      let cotizacionesQuery = supabase
        .from("cotizaciones")
        .select("id", { count: "exact", head: true });
      if (vehIds.length > 0) {
        cotizacionesQuery = cotizacionesQuery.or(
          `cliente_id.eq.${clienteId},vehiculo_id.in.(${vehIds.join(",")})`
        );
      } else {
        cotizacionesQuery = cotizacionesQuery.eq("cliente_id", clienteId);
      }
      if (empresaId) {
        cotizacionesQuery = cotizacionesQuery.eq("empresa_id", empresaId);
      }

      const historialQuery =
        vehIds.length > 0
          ? supabase
              .from("historial_servicios")
              .select("id", { count: "exact", head: true })
              .in("vehiculo_id", vehIds)
          : null;

      let diferidosQuery = supabase
        .from("trabajos_diferidos")
        .select("id", { count: "exact", head: true });
      if (vehIds.length > 0) {
        diferidosQuery = diferidosQuery.or(
          `cliente_id.eq.${clienteId},vehiculo_id.in.(${vehIds.join(",")})`
        );
      } else {
        diferidosQuery = diferidosQuery.eq("cliente_id", clienteId);
      }
      if (empresaId) {
        diferidosQuery = diferidosQuery.eq("empresa_id", empresaId);
      }

      const citasQuery = supabase
        .from("citas")
        .select("id", { count: "exact", head: true })
        .eq("cliente_id", clienteId);

      const oportunidadesQuery = supabase
        .from("oportunidades_venta")
        .select("id", { count: "exact", head: true })
        .eq("cliente_id", clienteId);

      const [
        ordenesRes,
        cotizacionesRes,
        historialRes,
        diferidosRes,
        citasRes,
        oportunidadesRes,
      ] = await Promise.all([
        ordenesQuery ?? Promise.resolve({ count: 0, error: null }),
        cotizacionesQuery,
        historialQuery ?? Promise.resolve({ count: 0, error: null }),
        diferidosQuery,
        citasQuery,
        oportunidadesQuery,
      ]);

      const queryError =
        ordenesRes.error ||
        cotizacionesRes.error ||
        historialRes.error ||
        diferidosRes.error ||
        citasRes.error ||
        oportunidadesRes.error;

      if (queryError) {
        console.error("Error al verificar historial del cliente:", queryError);
        return {
          canDelete: false,
          blockers: [],
          error:
            "No se pudo verificar el historial asociado del cliente. Intenta nuevamente.",
        };
      }

      const blockers: DeleteBlockerItem[] = [];

      const ordenesCount = ordenesRes.count ?? 0;
      if (ordenesCount > 0) {
        blockers.push({
          key: "ordenes_servicio",
          count: ordenesCount,
          label: `${ordenesCount} ${
            ordenesCount === 1 ? "orden de servicio" : "órdenes de servicio"
          }`,
          detail: "Tiene órdenes de trabajo registradas en el taller.",
        });
      }

      const cotizacionesCount = cotizacionesRes.count ?? 0;
      if (cotizacionesCount > 0) {
        blockers.push({
          key: "cotizaciones",
          count: cotizacionesCount,
          label: `${cotizacionesCount} ${
            cotizacionesCount === 1 ? "cotización" : "cotizaciones"
          }`,
          detail: "Cuenta con presupuestos o cotizaciones vinculadas.",
        });
      }

      const historialCount = historialRes.count ?? 0;
      if (historialCount > 0) {
        blockers.push({
          key: "historial_servicios",
          count: historialCount,
          label: `${historialCount} ${
            historialCount === 1
              ? "registro en historial de servicios"
              : "registros en historial de servicios"
          }`,
          detail: "Existen servicios previos registrados para sus vehículos.",
        });
      }

      const diferidosCount = diferidosRes.count ?? 0;
      if (diferidosCount > 0) {
        blockers.push({
          key: "trabajos_diferidos",
          count: diferidosCount,
          label: `${diferidosCount} ${
            diferidosCount === 1 ? "trabajo diferido" : "trabajos diferidos"
          }`,
          detail: "Tiene hallazgos o recomendaciones DVI registradas.",
        });
      }

      const citasCount = citasRes.count ?? 0;
      if (citasCount > 0) {
        blockers.push({
          key: "citas",
          count: citasCount,
          label: `${citasCount} ${
            citasCount === 1 ? "cita agendada" : "citas agendadas"
          }`,
          detail: "Tiene citas vinculadas en el calendario del taller.",
        });
      }

      const oportunidadesCount = oportunidadesRes.count ?? 0;
      if (oportunidadesCount > 0) {
        blockers.push({
          key: "oportunidades_venta",
          count: oportunidadesCount,
          label: `${oportunidadesCount} ${
            oportunidadesCount === 1
              ? "oportunidad de venta"
              : "oportunidades de venta"
          }`,
          detail: "Tiene seguimiento comercial activo o histórico en CRM.",
        });
      }

      const warnings: string[] = [];
      if (blockers.length === 0 && vehiculos.length > 0) {
        const preview = vehiculos.slice(0, 5).map(formatVehiculoLabel).join(", ");
        const extra =
          vehiculos.length > 5 ? ` y ${vehiculos.length - 5} más` : "";
        warnings.push(
          `También se ${
            vehiculos.length === 1 ? "eliminará 1 vehículo registrado" : `eliminarán ${vehiculos.length} vehículos registrados`
          } sin historial: ${preview}${extra}.`
        );
      }

      return {
        canDelete: blockers.length === 0,
        blockers,
        warnings,
        error: null,
      };
    } catch (err: any) {
      console.error("Error inesperado verificando eliminación de cliente:", err);
      return {
        canDelete: false,
        blockers: [],
        error:
          err?.message ||
          "No se pudo verificar el historial asociado del cliente. Intenta nuevamente.",
      };
    }
  },

  /**
   * Elimina un cliente solo si no tiene órdenes, cotizaciones, historial, diferidos, citas ni oportunidades asociadas.
   */
  async eliminarCliente(
    params: { clienteId: string; empresaId?: string; nombre?: string },
    client?: SupabaseClientLike
  ): Promise<DeleteExecutionResult> {
    const { clienteId, empresaId, nombre } = params;
    const supabase = client ?? createClient();

    const check = await this.verificarEliminacionCliente(
      clienteId,
      empresaId,
      supabase
    );
    if (check.error) {
      return { success: false, error: check.error };
    }
    if (!check.canDelete) {
      return {
        success: false,
        blockers: check.blockers,
        error: "Este cliente tiene registros asociados y no puede eliminarse.",
      };
    }

    try {
      let deleteQuery = supabase.from("clientes").delete().eq("id", clienteId);
      if (empresaId) {
        deleteQuery = deleteQuery.eq("empresa_id", empresaId);
      }

      const { error } = await deleteQuery;
      if (error) {
        if (error.message?.includes("SYSTEM_CLIENT_PROTECTED")) {
          return {
            success: false,
            error:
              'El cliente base del sistema "Público en general" está protegido y no puede eliminarse.',
          };
        }
        if (error.code === "23503") {
          return {
            success: false,
            error:
              "No se puede eliminar este cliente porque tiene registros asociados en la base de datos.",
          };
        }
        return {
          success: false,
          error: error.message || "No se pudo eliminar el cliente.",
        };
      }

      auditLogService
        .logCustomEvent({
          entityType: "clientes",
          entityId: clienteId,
          action: "DELETE",
          severity: "WARNING",
          summary: `Eliminó al cliente "${nombre || clienteId}"`,
        })
        .catch(() => {});

      return { success: true, error: null };
    } catch (err: any) {
      console.error("Error al eliminar cliente:", err);
      return {
        success: false,
        error: err?.message || "No se pudo eliminar el cliente.",
      };
    }
  },
};
