"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Rocket, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";

interface ChecklistItem {
  id: string;
  label: string;
  href: string;
  done: boolean;
}

export function ActivationChecklistCard() {
  const { empresa } = useTenant();
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProgress() {
      if (!empresa?.id) return;
      try {
        const supabase = createClient();
        const [
          { count: tiresCount },
          { count: clientsCount },
          { count: pagosCount },
          { data: fiscalData },
        ] = await Promise.all([
          supabase
            .from("inventario_llantas")
            .select("id", { count: "exact", head: true })
            .eq("empresa_id", empresa.id),
          supabase
            .from("clientes")
            .select("id", { count: "exact", head: true })
            .eq("empresa_id", empresa.id),
          supabase
            .from("tenant_metodos_pago")
            .select("id", { count: "exact", head: true })
            .eq("empresa_id", empresa.id),
          supabase
            .from("tenant_fiscal_config")
            .select("rfc")
            .eq("empresa_id", empresa.id)
            .maybeSingle(),
        ]);

        if (!active) return;

        setItems([
          {
            id: "brand",
            label: "Personaliza el logo y colores de tu taller",
            href: "/configuracion?tab=Marca",
            done: Boolean(empresa.logo_url),
          },
          {
            id: "inventory",
            label: "Carga tu catálogo inicial de llantas (Excel / CSV)",
            href: "/inventario",
            done: (tiresCount || 0) > 0,
          },
          {
            id: "clients",
            label: "Registra o importa tu primer cliente",
            href: "/clientes",
            done: (clientsCount || 0) > 0,
          },
          {
            id: "payments",
            label: "Configura tus métodos de cobro y terminales",
            href: "/configuracion?tab=Pagos",
            done: (pagosCount || 0) > 0,
          },
          {
            id: "fiscal",
            label: "Configura datos fiscales CFDI 4.0 o integraciones",
            href: "/configuracion?tab=Integraciones",
            done: Boolean(fiscalData?.rfc),
          },
        ]);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadProgress();
    return () => {
      active = false;
    };
  }, [empresa?.id, empresa?.logo_url]);

  if (loading || items.length === 0) return null;

  const completed = items.filter((i) => i.done).length;
  const pct = Math.round((completed / items.length) * 100);

  // Auto-oculta cuando el taller ya está 100% activado
  if (completed === items.length) return null;

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#1C3EFF]/10 text-[#1C3EFF] flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Primeros pasos de activación ({completed}/{items.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Deja listo tu taller en menos de 48 horas.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2">
            <div className="w-24 h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div className="h-full bg-[#1C3EFF] rounded-full transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[11px] font-mono font-bold text-slate-700">{pct}%</span>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
            aria-label="Contraer checklist"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
          {items.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={`p-3 rounded-xl border text-xs flex flex-col justify-between gap-2 transition-colors ${
                item.done
                  ? "bg-emerald-50/50 border-emerald-200/80 text-emerald-900"
                  : "bg-slate-50/70 border-slate-200/80 hover:border-[#1C3EFF]/50 text-slate-800"
              }`}
            >
              <div className="flex items-start gap-2">
                {item.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <span className={`leading-snug font-semibold ${item.done ? "line-through opacity-75" : ""}`}>
                  {item.label}
                </span>
              </div>
              {!item.done && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1C3EFF]">
                  Configurar <ArrowRight className="w-3 h-3" />
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
