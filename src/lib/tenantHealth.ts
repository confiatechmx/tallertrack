export type BillingStatus =
  | "AL_CORRIENTE"
  | "GRACIA_7D"
  | "SOLO_LECTURA"
  | "SUSPENDIDO";

export type HealthLevel = "SALUDABLE" | "ATENCION" | "RIESGO_CHURN";

export interface TenantHealthAssessment {
  billingStatus: BillingStatus;
  diasRestantesVigencia: number | null;
  diasMora: number;
  healthScore: number; // 0..100
  healthLevel: HealthLevel;
  horasSinActividad: number | null;
  churnRisk: boolean;
  reasons: string[];
}

export interface TenantHealthInput {
  id: string;
  nombre_comercial: string;
  activo: boolean;
  ambiente: "PRODUCTION" | "SANDBOX" | "DEMO";
  plan_suscripcion: string;
  total_ordenes?: number;
  total_vehiculos?: number;
  total_perfiles?: number;
  ultima_actividad_at?: string | null;
  custom_metadata?: {
    suscripcion?: {
      vigencia_hasta?: string;
      ultimo_pago_at?: string;
      monto?: number;
    };
    [key: string]: unknown;
  } | null;
}

const MS_PER_HOUR = 1000 * 60 * 60;
const MS_PER_DAY = MS_PER_HOUR * 24;

/**
 * Calcula el estado de facturación SaaS (Billing MVP) y el Health Score / Churn Sensor
 * de un tenant de TallerTrack de forma determinista.
 */
export function assessTenantHealth(
  tenant: TenantHealthInput,
  now: Date = new Date()
): TenantHealthAssessment {
  const reasons: string[] = [];

  // 1. Billing Status
  let billingStatus: BillingStatus = "AL_CORRIENTE";
  let diasRestantesVigencia: number | null = null;
  let diasMora = 0;

  if (!tenant.activo) {
    billingStatus = "SUSPENDIDO";
    reasons.push("Tenant suspendido manualmente (Kill-Switch)");
  } else {
    const vigenciaStr = tenant.custom_metadata?.suscripcion?.vigencia_hasta;
    if (vigenciaStr) {
      const vigenciaDate = new Date(vigenciaStr);
      if (!Number.isNaN(vigenciaDate.getTime())) {
        const diffDays = Math.floor((vigenciaDate.getTime() - now.getTime()) / MS_PER_DAY);
        diasRestantesVigencia = diffDays;
        if (diffDays < 0) {
          diasMora = Math.abs(diffDays);
          if (diasMora <= 7) {
            billingStatus = "GRACIA_7D";
            reasons.push(`Suscripción vencida hace ${diasMora} día(s) (en período de gracia)`);
          } else {
            billingStatus = "SOLO_LECTURA";
            reasons.push(`Suscripción vencida hace ${diasMora} días (>7d mora)`);
          }
        }
      }
    } else if (tenant.ambiente === "PRODUCTION") {
      reasons.push("Sin fecha de vigencia registrada");
    }
  }

  // 2. Actividad reciente y Churn Sensor (>48h en PRODUCTION activo)
  let horasSinActividad: number | null = null;
  if (tenant.ultima_actividad_at) {
    const lastAct = new Date(tenant.ultima_actividad_at);
    if (!Number.isNaN(lastAct.getTime())) {
      horasSinActividad = Math.max(
        0,
        Math.round((now.getTime() - lastAct.getTime()) / MS_PER_HOUR)
      );
    }
  }

  // 3. Health Score (0..100)
  let score = 100;

  if (billingStatus === "SUSPENDIDO") {
    score = 0;
  } else {
    if (billingStatus === "GRACIA_7D") score -= 25;
    if (billingStatus === "SOLO_LECTURA") score -= 50;

    if ((tenant.total_ordenes || 0) === 0) {
      score -= 20;
      reasons.push("Sin órdenes registradas");
    }
    if ((tenant.total_perfiles || 0) <= 1) {
      score -= 10;
      reasons.push("Solo 1 usuario activo");
    }
    if (horasSinActividad !== null) {
      if (horasSinActividad >= 72) {
        score -= 35;
        reasons.push(`Inactivo ${horasSinActividad}h (>72h)`);
      } else if (horasSinActividad >= 48) {
        score -= 20;
        reasons.push(`Inactivo ${horasSinActividad}h (>48h)`);
      }
    }
  }

  const healthScore = Math.max(0, Math.min(100, score));
  const healthLevel: HealthLevel =
    healthScore >= 75 ? "SALUDABLE" : healthScore >= 45 ? "ATENCION" : "RIESGO_CHURN";

  const churnRisk =
    tenant.activo &&
    tenant.ambiente === "PRODUCTION" &&
    (healthLevel === "RIESGO_CHURN" ||
      (horasSinActividad !== null && horasSinActividad >= 48) ||
      billingStatus === "SOLO_LECTURA");

  return {
    billingStatus,
    diasRestantesVigencia,
    diasMora,
    healthScore,
    healthLevel,
    horasSinActividad,
    churnRisk,
    reasons,
  };
}
