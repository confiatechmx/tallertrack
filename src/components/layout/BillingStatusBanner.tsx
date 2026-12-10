"use client";

import React, { useMemo } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { useTenant } from "@/context/TenantContext";
import { assessTenantHealth } from "@/lib/tenantHealth";

export function BillingStatusBanner() {
  const { empresa, impersonation } = useTenant();

  const assessment = useMemo(() => {
    if (!empresa || empresa.ambiente !== "PRODUCTION") return null;
    if (impersonation?.isImpersonating) return null;

    return assessTenantHealth({
      id: empresa.id,
      nombre_comercial: empresa.nombre_comercial,
      activo: empresa.activo !== false,
      ambiente: empresa.ambiente || "PRODUCTION",
      plan_suscripcion: empresa.plan_suscripcion || "STARTER",
      custom_metadata: empresa.custom_metadata || {},
    });
  }, [empresa, impersonation?.isImpersonating]);

  if (!assessment) return null;

  if (assessment.billingStatus === "GRACIA_7D") {
    const diasRestantesGracia = Math.max(0, 7 - assessment.diasMora);
    return (
      <div
        role="status"
        className="w-full bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium"
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            <strong>Suscripción vencida (Período de Gracia):</strong> tu plan venció hace{" "}
            {assessment.diasMora} día(s). Te quedan <strong>{diasRestantesGracia} día(s)</strong>{" "}
            antes de pasar a modo Solo Lectura.
          </span>
        </div>
        <span className="text-[11px] font-bold text-amber-800 shrink-0">
          Regulariza tu pago con soporte TallerTrack
        </span>
      </div>
    );
  }

  if (
    assessment.billingStatus === "SOLO_LECTURA" ||
    assessment.billingStatus === "SUSPENDIDO"
  ) {
    return (
      <div
        role="alert"
        className="w-full bg-rose-600 text-white px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold shadow-sm"
      >
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {assessment.billingStatus === "SUSPENDIDO"
              ? "Cuenta suspendida por administración. Contacta a soporte de TallerTrack para reactivar el acceso operativo."
              : `Cuenta en Modo Solo Lectura (${assessment.diasMora} días de mora). Puedes consultar historial y reportes, pero regulariza tu suscripción para operar con normalidad.`}
          </span>
        </div>
        <span className="px-2.5 py-1 rounded-md bg-white/15 font-mono text-[10px] shrink-0">
          SOLO LECTURA
        </span>
      </div>
    );
  }

  return null;
}
