"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CreditCard,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";
import {
  TALLERTRACK_PLANS,
  classifyPlanTransition,
  type BillingInterval,
  type PlanKey,
  type PlanTransitionType,
} from "@/lib/stripe";

interface SubRow {
  plan: PlanKey;
  intervalo: BillingInterval;
  estatus: string;
  monto_mxn: number;
  periodo_actual_fin: string | null;
  gracia_hasta: string | null;
  cancel_at_period_end: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_schedule_id: string | null;
  pending_plan: PlanKey | null;
  pending_intervalo: BillingInterval | null;
  pending_effective_at: string | null;
}

interface PreviewData {
  transition: PlanTransitionType;
  currentPlan: PlanKey;
  currentInterval: BillingInterval;
  targetPlan: PlanKey;
  targetInterval: BillingInterval;
  effectiveAt: string | null;
  nextRenewalAt?: string | null;
  targetAmountMxn: number;
  amountDueTodayMxn: number;
  creditAppliedMxn: number;
}

interface LimitErrorState {
  targetPlan: PlanKey;
  reasons: string[];
}

interface TenantBillingPanelProps {
  onNavigateTab?: (tab: "Personal" | "Sucursales") => void;
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  ACTIVO: {
    label: "Activa",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  TRIAL: {
    label: "Prueba",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  GRACIA: {
    label: "Pago pendiente",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  SOLO_LECTURA: {
    label: "Solo lectura",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  SUSPENDIDO: {
    label: "Suspendida",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  CANCELADO: {
    label: "Cancelada",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

function formatDateMx(iso: string | null | undefined): string {
  if (!iso) return "por confirmar";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "por confirmar";
  return d.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatMxn(amount: number): string {
  return `$${amount.toLocaleString("es-MX", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function TenantBillingPanel({ onNavigateTab }: TenantBillingPanelProps) {
  const { empresa } = useTenant();
  const [sub, setSub] = useState<SubRow | null>(null);
  const [activeUsers, setActiveUsers] = useState<number>(0);
  const [activeBranches, setActiveBranches] = useState<number>(0);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);

  // Modal de confirmación / prorrateo
  const [modalOpen, setModalOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [limitError, setLimitError] = useState<LimitErrorState | null>(null);
  const [confirming, setConfirming] = useState(false);

  const loadBillingState = useCallback(async () => {
    if (!empresa?.id) return;
    try {
      const supabase = createClient();
      const [{ data: subData }, { data: perfilesData }, { data: sucursalesData }] =
        await Promise.all([
          supabase
            .from("tenant_subscriptions")
            .select(
              "plan, intervalo, estatus, monto_mxn, periodo_actual_fin, gracia_hasta, cancel_at_period_end, stripe_customer_id, stripe_subscription_id, stripe_schedule_id, pending_plan, pending_intervalo, pending_effective_at"
            )
            .eq("empresa_id", empresa.id)
            .maybeSingle(),
          supabase.from("perfiles").select("id, rol").eq("empresa_id", empresa.id),
          supabase.from("sucursales").select("id, activa").eq("empresa_id", empresa.id),
        ]);

      if (subData) {
        const normalized = subData as SubRow;
        setSub(normalized);
        setInterval(normalized.intervalo === "year" ? "year" : "month");
      }

      const usersCount = (perfilesData || []).filter(
        (p) => String(p.rol || "").toUpperCase() !== "SUPERADMIN"
      ).length;
      const branchesCount = (sucursalesData || []).filter((s) => s.activa !== false).length;
      setActiveUsers(usersCount);
      setActiveBranches(branchesCount);
    } finally {
      setLoading(false);
    }
  }, [empresa?.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const billingResult = params.get("billing");
    if (billingResult === "success") {
      toast.success("¡Pago recibido! Tu suscripción se está activando en unos segundos.");
    } else if (billingResult === "cancelled") {
      toast.info("Proceso de pago cancelado. No se realizó ningún cargo.");
    }
  }, []);

  useEffect(() => {
    loadBillingState();
  }, [loadBillingState]);

  const currentPlanKey: PlanKey =
    (sub?.plan && sub.plan in TALLERTRACK_PLANS
      ? sub.plan
      : (String(empresa?.plan_suscripcion || "STARTER").toUpperCase() as PlanKey)) in
    TALLERTRACK_PLANS
      ? ((sub?.plan || String(empresa?.plan_suscripcion || "STARTER").toUpperCase()) as PlanKey)
      : "STARTER";
  const currentInterval: BillingInterval = sub?.intervalo === "year" ? "year" : "month";
  const currentStatus = String(sub?.estatus || "TRIAL").toUpperCase();
  const hasLiveSubscription = Boolean(
    sub?.stripe_subscription_id && ["ACTIVO", "TRIAL", "GRACIA"].includes(currentStatus)
  );
  const isPastDue = currentStatus === "GRACIA";
  const badge = STATUS_META[currentStatus] || STATUS_META.TRIAL;
  const currentPlanDef = TALLERTRACK_PLANS[currentPlanKey];

  const userPct =
    currentPlanDef.maxUsers === null
      ? 0
      : Math.min(100, Math.round((activeUsers / currentPlanDef.maxUsers) * 100));
  const branchPct =
    currentPlanDef.maxBranches === null
      ? 0
      : Math.min(100, Math.round((activeBranches / currentPlanDef.maxBranches) * 100));

  const openPortal = async () => {
    setOpeningPortal(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        toast.info(json.error || "Aún no hay facturas registradas en Stripe.");
        return;
      }
      window.location.href = json.url;
    } catch {
      toast.error("Error de red al abrir el portal de pagos.");
    } finally {
      setOpeningPortal(false);
    }
  };

  const handlePlanAction = async (targetPlan: PlanKey) => {
    if (isPastDue) {
      toast.info("Primero liquida tu pago pendiente en Facturas y tarjeta.");
      return;
    }

    // Si NO tiene suscripción activa en Stripe -> Checkout normal
    if (!hasLiveSubscription) {
      setBusyKey(`${targetPlan}-${interval}`);
      try {
        const res = await fetch("/api/billing/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan: targetPlan, interval }),
        });
        const json = (await res.json()) as {
          url?: string;
          error?: string;
          code?: string;
          reasons?: string[];
        };
        if (!res.ok || !json.url) {
          if (json.code === "LIMIT_EXCEEDED" && json.reasons?.length) {
            setLimitError({ targetPlan, reasons: json.reasons });
            setPreview(null);
            setModalOpen(true);
          } else if (json.code === "BILLING_NOT_CONFIGURED") {
            toast.info(json.error || "Facturación en línea disponible próximamente.");
          } else {
            toast.error(json.error || "No se pudo iniciar el pago.");
          }
          return;
        }
        window.location.href = json.url;
      } catch {
        toast.error("Error de red al conectar con facturación.");
      } finally {
        setBusyKey(null);
      }
      return;
    }

    // Si YA tiene suscripción activa -> Preview de cambio de plan en modal
    setPreview(null);
    setLimitError(null);
    setModalOpen(true);
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/billing/change-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: targetPlan, interval, mode: "preview" }),
      });
      const json = (await res.json()) as PreviewData & {
        error?: string;
        code?: string;
        reasons?: string[];
      };
      if (!res.ok) {
        if (json.code === "LIMIT_EXCEEDED" && json.reasons?.length) {
          setLimitError({ targetPlan, reasons: json.reasons });
        } else {
          setModalOpen(false);
          toast.error(json.error || "No se pudo calcular el cambio de plan.");
        }
        return;
      }
      if (json.transition === "NOOP") {
        setModalOpen(false);
        toast.info("Ya te encuentras en este plan e intervalo.");
        return;
      }
      setPreview(json);
    } catch {
      setModalOpen(false);
      toast.error("Error de red al consultar el prorrateo en Stripe.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmChange = async () => {
    if (!preview) return;
    setConfirming(true);
    try {
      const res = await fetch("/api/billing/change-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: preview.targetPlan,
          interval: preview.targetInterval,
          mode: "confirm",
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; transition?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudo aplicar el cambio de plan.");
        return;
      }
      setModalOpen(false);
      setPreview(null);
      if (json.transition === "SCHEDULE_PERIOD_END") {
        toast.success("Cambio programado correctamente para tu próxima renovación.");
      } else {
        toast.success("¡Plan actualizado con éxito!");
      }
      await loadBillingState();
    } catch {
      toast.error("Error de red al confirmar el cambio.");
    } finally {
      setConfirming(false);
    }
  };

  const handleCancelScheduled = async () => {
    setBusyKey("cancel-schedule");
    try {
      const res = await fetch("/api/billing/change-plan", { method: "DELETE" });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudo cancelar el cambio programado.");
        return;
      }
      toast.success("Cambio programado cancelado. Conservarás tu plan actual.");
      await loadBillingState();
    } catch {
      toast.error("Error de red.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleReactivate = async () => {
    setBusyKey("reactivate");
    try {
      const res = await fetch("/api/billing/reactivate", { method: "POST" });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudo reactivar la suscripción.");
        return;
      }
      toast.success("¡Suscripción reactivada correctamente!");
      await loadBillingState();
    } catch {
      toast.error("Error de red.");
    } finally {
      setBusyKey(null);
    }
  };

  const getCtaLabel = (targetKey: PlanKey): { label: string; disabled: boolean } => {
    const isCurrent =
      hasLiveSubscription &&
      currentPlanKey === targetKey &&
      currentInterval === interval;
    if (isCurrent) return { label: "Plan actual", disabled: true };
    if (isPastDue) return { label: "Liquida tu adeudo", disabled: true };
    if (!hasLiveSubscription) {
      return { label: `Elegir ${TALLERTRACK_PLANS[targetKey].nombre}`, disabled: false };
    }
    const transition = classifyPlanTransition(
      currentPlanKey,
      currentInterval,
      targetKey,
      interval
    );
    if (currentPlanKey === targetKey && currentInterval !== interval) {
      return {
        label: interval === "year" ? "Cambiar a Anual" : "Programar Mensual",
        disabled: false,
      };
    }
    if (transition === "IMMEDIATE_PRORATE") {
      return { label: `Subir a ${TALLERTRACK_PLANS[targetKey].nombre}`, disabled: false };
    }
    return { label: `Programar ${TALLERTRACK_PLANS[targetKey].nombre}`, disabled: false };
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200/80 rounded-2xl p-8 flex items-center justify-center gap-3 text-slate-500 text-xs">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        Cargando tu suscripción y consumo...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Tarjeta Resumen del Plan Activo + Medidores de Uso */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Plan {currentPlanDef.nombre}
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {formatMxn(
                sub?.monto_mxn ||
                  (currentInterval === "year"
                    ? currentPlanDef.anualMxn
                    : currentPlanDef.mensualMxn)
              )}{" "}
              MXN / {currentInterval === "year" ? "año" : "mes"}
              {sub?.periodo_actual_fin
                ? ` · Próxima renovación: ${formatDateMx(sub.periodo_actual_fin)}`
                : ""}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {sub?.stripe_customer_id && (
              <button
                type="button"
                disabled={openingPortal}
                onClick={openPortal}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {openingPortal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                )}
                Facturas y tarjeta
              </button>
            )}
          </div>
        </div>

        {/* Medidores reales de uso */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/60 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                Usuarios activos
              </span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {activeUsers} /{" "}
                {currentPlanDef.maxUsers === null ? "Ilimitados" : currentPlanDef.maxUsers}
              </span>
            </div>
            {currentPlanDef.maxUsers !== null ? (
              <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    userPct >= 90 ? "bg-amber-500" : "bg-[#1C3EFF]"
                  }`}
                  style={{ width: `${userPct}%` }}
                />
              </div>
            ) : (
              <p className="text-[11px] text-emerald-700 font-medium">
                Sin límite de asientos en tu plan.
              </p>
            )}
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/60 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                Sucursales activas
              </span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {activeBranches} /{" "}
                {currentPlanDef.maxBranches === null ? "Ilimitadas" : currentPlanDef.maxBranches}
              </span>
            </div>
            {currentPlanDef.maxBranches !== null ? (
              <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    branchPct >= 100 ? "bg-amber-500" : "bg-emerald-600"
                  }`}
                  style={{ width: `${branchPct}%` }}
                />
              </div>
            ) : (
              <p className="text-[11px] text-emerald-700 font-medium">
                Multi-sucursal habilitado.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 2. Banners de estado accionables */}
      {isPastDue && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-amber-900">
                Tienes un pago pendiente (periodo de gracia hasta {formatDateMx(sub?.gracia_hasta)})
              </p>
              <p className="text-xs text-amber-800/90">
                Actualiza tu tarjeta y liquida tu factura antes de cambiar de plan para evitar el modo solo lectura.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openPortal}
            disabled={openingPortal}
            className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Ir a pagar
          </button>
        </div>
      )}

      {sub?.cancel_at_period_end && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CalendarClock className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-rose-900">
                Cancelación programada para el {formatDateMx(sub.periodo_actual_fin)}
              </p>
              <p className="text-xs text-rose-800/90">
                Tu taller conservará acceso completo hasta esa fecha. Si cambiaste de opinión, reactiva en 1 clic.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReactivate}
            disabled={busyKey === "reactivate"}
            className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
          >
            {busyKey === "reactivate" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Reactivar suscripción
          </button>
        </div>
      )}

      {sub?.pending_plan && !sub?.cancel_at_period_end && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CalendarClock className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-sky-900">
                Cambio programado a {TALLERTRACK_PLANS[sub.pending_plan]?.nombre || sub.pending_plan}{" "}
                ({sub.pending_intervalo === "year" ? "Anual" : "Mensual"})
              </p>
              <p className="text-xs text-sky-800/90">
                Conservas tu plan actual hasta el {formatDateMx(sub.pending_effective_at)}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancelScheduled}
            disabled={busyKey === "cancel-schedule"}
            className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-sky-100 border border-sky-300 text-sky-900 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
          >
            {busyKey === "cancel-schedule" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              "Mantener plan actual"
            )}
          </button>
        </div>
      )}

      {/* 3. Selector de ciclo + 3 tarjetas editoriales */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Cambiar plan o ciclo de facturación
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upgrades y cambio a anual aplican de inmediato con prorrateo real. Downgrades se programan al final del periodo.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setInterval("month")}
              className={`min-h-[38px] px-3.5 rounded-lg font-bold cursor-pointer transition-all ${
                interval === "month"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setInterval("year")}
              className={`min-h-[38px] px-3.5 rounded-lg font-bold cursor-pointer transition-all ${
                interval === "year"
                  ? "bg-white text-[#1C3EFF] shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Anual · 2m gratis
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
          {(Object.keys(TALLERTRACK_PLANS) as PlanKey[]).map((key) => {
            const plan = TALLERTRACK_PLANS[key];
            const price = interval === "year" ? plan.anualMxn : plan.mensualMxn;
            const cta = getCtaLabel(key);
            const isActiveCard =
              hasLiveSubscription && currentPlanKey === key && currentInterval === interval;

            return (
              <div
                key={key}
                className={`rounded-2xl p-5 flex flex-col justify-between border transition-all ${
                  isActiveCard
                    ? "border-emerald-300 bg-emerald-50/20"
                    : plan.destacado
                    ? "border-2 border-[#1C3EFF] bg-white shadow-sm"
                    : "border-slate-200 bg-slate-50/50"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900">{plan.nombre}</h4>
                    {isActiveCard ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Actual
                      </span>
                    ) : plan.destacado ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1C3EFF] text-white">
                        Recomendado
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500">{plan.subtitulo}</p>
                  <div className="flex items-baseline gap-1.5 pt-1">
                    <span className="text-3xl font-extrabold font-mono text-slate-900 tabular-nums">
                      {formatMxn(price)}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      MXN / {interval === "year" ? "año" : "mes"}
                    </span>
                  </div>
                  <ul className="space-y-2 pt-2 border-t border-slate-200/70">
                    {plan.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2 text-xs text-slate-600 leading-snug"
                      >
                        <Check className="w-3.5 h-3.5 text-[#1C3EFF] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={cta.disabled || busyKey !== null}
                  onClick={() => handlePlanAction(key)}
                  className={`mt-5 w-full min-h-[48px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-55 disabled:cursor-not-allowed ${
                    isActiveCard
                      ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                      : plan.destacado
                      ? "bg-[#1C3EFF] hover:bg-[#1532D4] text-white shadow-xs"
                      : "bg-white hover:bg-slate-50 border border-slate-300 text-slate-900"
                  }`}
                >
                  {busyKey === `${key}-${interval}` ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    cta.label
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Pagos procesados de forma segura con Stripe México. Tus datos y órdenes jamás se pierden al cambiar de plan.
          </span>
        </div>
      </div>

      {/* 4. Modal transparente de confirmación / prorrateo / límites */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">
                {limitError
                  ? "Ajusta tu uso antes de cambiar"
                  : preview?.transition === "SCHEDULE_PERIOD_END"
                  ? "Programar cambio de plan"
                  : "Confirmar cambio de plan"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {previewLoading ? (
                <div className="py-8 flex flex-col items-center gap-3 text-slate-500 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-[#1C3EFF]" />
                  Calculando prorrateo exacto en Stripe...
                </div>
              ) : limitError ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      Excedes la capacidad de {TALLERTRACK_PLANS[limitError.targetPlan].nombre}
                    </div>
                    <ul className="space-y-1 text-xs text-amber-800 list-disc pl-5">
                      {limitError.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex items-center gap-2">
                    {onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          onNavigateTab(
                            limitError.reasons.some((r) => r.toLowerCase().includes("sucursal"))
                              ? "Sucursales"
                              : "Personal"
                          );
                        }}
                        className="flex-1 min-h-[48px] rounded-xl bg-[#1C3EFF] hover:bg-[#1532D4] text-white text-xs font-bold cursor-pointer"
                      >
                        Ajustar ahora
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="flex-1 min-h-[48px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Entendido
                    </button>
                  </div>
                </div>
              ) : preview?.transition === "IMMEDIATE_PRORATE" ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                    <span>
                      {TALLERTRACK_PLANS[preview.currentPlan].nombre} (
                      {preview.currentInterval === "year" ? "Anual" : "Mensual"})
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#1C3EFF]" />
                    <span className="text-[#1C3EFF]">
                      {TALLERTRACK_PLANS[preview.targetPlan].nombre} (
                      {preview.targetInterval === "year" ? "Anual" : "Mensual"})
                    </span>
                  </div>

                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-slate-600">Nuevo plan</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMxn(preview.targetAmountMxn)} MXN
                      </span>
                    </div>
                    {preview.creditAppliedMxn > 0 && (
                      <div className="flex items-center justify-between px-4 py-2.5">
                        <span className="text-emerald-700">
                          Crédito por días no usados
                        </span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          -{formatMxn(preview.creditAppliedMxn)} MXN
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between px-4 py-3 bg-slate-50">
                      <span className="font-bold text-slate-900">Total a cobrar hoy</span>
                      <span className="font-mono text-base font-extrabold text-[#1C3EFF] tabular-nums">
                        {formatMxn(preview.amountDueTodayMxn)} MXN
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    El cambio aplica de inmediato usando tu tarjeta guardada. Próxima renovación:{" "}
                    <strong className="text-slate-700">
                      {formatDateMx(preview.nextRenewalAt)}
                    </strong>
                    .
                  </p>

                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      disabled={confirming}
                      className="flex-1 min-h-[48px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmChange}
                      disabled={confirming}
                      className="flex-1 min-h-[48px] rounded-xl bg-[#1C3EFF] hover:bg-[#1532D4] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {confirming && <Loader2 className="w-4 h-4 animate-spin" />}
                      Confirmar {formatMxn(preview.amountDueTodayMxn)}
                    </button>
                  </div>
                </div>
              ) : preview?.transition === "SCHEDULE_PERIOD_END" ? (
                <div className="space-y-4">
                  <div className="space-y-3 bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-xs">
                    <div className="flex items-start gap-2.5">
                      <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                      <div>
                        <p className="font-bold text-slate-900">Hoy</p>
                        <p className="text-slate-600">
                          Conservas{" "}
                          <strong>{TALLERTRACK_PLANS[preview.currentPlan].nombre}</strong> sin cargos extra.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <div className="w-2 h-2 rounded-full bg-[#1C3EFF] mt-1.5 shrink-0" />
                      <div>
                        <p className="font-bold text-slate-900">
                          {formatDateMx(preview.effectiveAt)}
                        </p>
                        <p className="text-slate-600">
                          Cambia automáticamente a{" "}
                          <strong>
                            {TALLERTRACK_PLANS[preview.targetPlan].nombre} (
                            {preview.targetInterval === "year" ? "Anual" : "Mensual"})
                          </strong>{" "}
                          por{" "}
                          <span className="font-mono font-bold">
                            {formatMxn(preview.targetAmountMxn)} MXN
                          </span>
                          .
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      disabled={confirming}
                      className="flex-1 min-h-[48px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmChange}
                      disabled={confirming}
                      className="flex-1 min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {confirming && <Loader2 className="w-4 h-4 animate-spin" />}
                      Programar cambio
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
