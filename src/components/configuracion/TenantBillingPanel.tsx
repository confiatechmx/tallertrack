"use client";

import React, { useEffect, useState } from "react";
import { Check, CreditCard, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";
import {
  TALLERTRACK_PLANS,
  type BillingInterval,
  type PlanKey,
} from "@/lib/stripe";

interface SubRow {
  plan: PlanKey;
  intervalo: BillingInterval;
  estatus: string;
  monto_mxn: number;
  periodo_actual_fin: string | null;
  gracia_hasta: string | null;
  stripe_customer_id: string | null;
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  ACTIVO: { label: "Activa", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  TRIAL: { label: "Periodo de Prueba", className: "bg-sky-50 text-sky-700 border-sky-200" },
  GRACIA: { label: "Pago Pendiente (Gracia)", className: "bg-amber-50 text-amber-800 border-amber-200" },
  SOLO_LECTURA: { label: "Solo Lectura", className: "bg-rose-50 text-rose-700 border-rose-200" },
  SUSPENDIDO: { label: "Suspendida", className: "bg-rose-50 text-rose-700 border-rose-200" },
  CANCELADO: { label: "Cancelada", className: "bg-slate-100 text-slate-600 border-slate-200" },
};

export function TenantBillingPanel() {
  const { empresa } = useTenant();
  const [sub, setSub] = useState<SubRow | null>(null);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<PlanKey | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);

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
    let active = true;
    async function loadSub() {
      if (!empresa?.id) return;
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from("tenant_subscriptions")
          .select("plan, intervalo, estatus, monto_mxn, periodo_actual_fin, gracia_hasta, stripe_customer_id")
          .eq("empresa_id", empresa.id)
          .maybeSingle();
        if (active && data) {
          setSub(data as SubRow);
          setInterval((data.intervalo === "year" ? "year" : "month") as BillingInterval);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSub();
    return () => {
      active = false;
    };
  }, [empresa?.id]);

  const handleCheckout = async (plan: PlanKey) => {
    setBusyPlan(plan);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, interval }),
      });
      const json = (await res.json()) as { url?: string; error?: string; code?: string };
      if (!res.ok || !json.url) {
        if (json.code === "BILLING_NOT_CONFIGURED") {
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
      setBusyPlan(null);
    }
  };

  const handlePortal = async () => {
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

  const currentStatus = sub?.estatus || "TRIAL";
  const badge = STATUS_BADGE[currentStatus] || STATUS_BADGE.TRIAL;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-slate-900">Suscripción y Facturación SaaS</h3>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.className}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {loading
              ? "Cargando estado de tu plan..."
              : `Plan actual: ${sub?.plan || empresa?.plan_suscripcion || "STARTER"}${
                  sub?.periodo_actual_fin
                    ? ` · Renueva el ${new Date(sub.periodo_actual_fin).toLocaleDateString("es-MX")}`
                    : ""
                }`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setInterval("month")}
              className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
                interval === "month" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setInterval("year")}
              className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
                interval === "year" ? "bg-white text-primary shadow-xs" : "text-slate-500"
              }`}
            >
              Anual (2m gratis)
            </button>
          </div>

          {sub?.stripe_customer_id && (
            <button
              type="button"
              disabled={openingPortal}
              onClick={handlePortal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {openingPortal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
              Facturas y tarjeta
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(Object.keys(TALLERTRACK_PLANS) as PlanKey[]).map((key) => {
          const plan = TALLERTRACK_PLANS[key];
          const price = interval === "year" ? plan.anualMxn : plan.mensualMxn;
          const isCurrent =
            sub?.plan === key && sub?.intervalo === interval && sub?.estatus === "ACTIVO";

          return (
            <div
              key={key}
              className={`rounded-xl p-4 flex flex-col justify-between border ${
                plan.destacado ? "border-[#1C3EFF] bg-blue-50/20" : "border-slate-200 bg-slate-50/40"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">{plan.nombre}</h4>
                  {plan.destacado && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1C3EFF] text-white">
                      Pro
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">{plan.subtitulo}</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-extrabold font-mono text-slate-900">
                    ${price.toLocaleString("es-MX")}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    MXN / {interval === "year" ? "año" : "mes"}
                  </span>
                </div>
                <p className="text-[10px] text-emerald-700 font-medium">
                  {interval === "year"
                    ? `Setup Fee $${plan.setupFeeMxn.toLocaleString("es-MX")} bonificado 100%`
                    : `+ Setup Fee $${plan.setupFeeMxn.toLocaleString("es-MX")} MXN pago único`}
                </p>
                <ul className="space-y-1.5 pt-1">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5 text-[11px] text-slate-600">
                      <Check className="w-3.5 h-3.5 text-[#1C3EFF] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || busyPlan !== null}
                onClick={() => handleCheckout(key)}
                className={`mt-4 w-full min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                  plan.destacado
                    ? "bg-[#1C3EFF] hover:bg-[#1532D4] text-white"
                    : "bg-white hover:bg-slate-50 border border-slate-300 text-slate-900"
                }`}
              >
                {busyPlan === key ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isCurrent ? (
                  "Plan Actual"
                ) : (
                  `Elegir ${plan.nombre}`
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>Pagos procesados de forma segura con Stripe México.</span>
      </div>
    </div>
  );
}
