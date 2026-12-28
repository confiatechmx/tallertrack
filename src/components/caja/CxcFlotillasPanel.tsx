"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Building2, MessageCircle, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { CxcCxpService } from "@/services/cxcCxpService";
import { computeCxcAging, type CxcOrderInput } from "@/lib/cxcCxpEngine";

interface CxcFlotillasPanelProps {
  cuentasPorCobrar: any[];
  onLoadOrderInPos: (orderId: string) => void;
}

export function CxcFlotillasPanel({
  cuentasPorCobrar,
  onLoadOrderInPos,
}: CxcFlotillasPanelProps) {
  const { empresa } = useTenant();
  const [creditMap, setCreditMap] = useState<
    Map<string, { credito_habilitado: boolean; limite_credito: number; dias_credito: number }>
  >(new Map());

  useEffect(() => {
    if (!empresa?.id) return;
    let active = true;
    CxcCxpService.obtenerMapaCreditoClientes(empresa.id).then((m) => {
      if (active) setCreditMap(m);
    });
    return () => {
      active = false;
    };
  }, [empresa?.id]);

  const aging = useMemo(() => {
    const inputs: CxcOrderInput[] = (cuentasPorCobrar || [])
      .filter((c: any) => c.estado !== "Cancelado")
      .map((c: any) => {
      const cli = c.vehiculos?.clientes;
      const cid = cli?.id || c.cliente_id || `anon-${c.id}`;
      const credit = creditMap.get(cid);
      return {
        ordenId: c.id,
        folio: Number(c.folio || 0),
        clienteId: cid,
        clienteNombre: cli?.nombre || "Cliente Mostrador",
        clienteTelefono: cli?.telefono || null,
        vehiculoLabel: `${c.vehiculos?.marca || ""} ${c.vehiculos?.modelo || ""} (${c.vehiculos?.placas || "S/P"})`.trim(),
        fechaIngreso: c.fecha_ingreso || new Date().toISOString(),
        saldoPendiente: Number(c.saldo || 0),
        creditoHabilitado: credit?.credito_habilitado ?? false,
        limiteCreditoCliente: credit?.limite_credito ?? 0,
        diasCreditoCliente: credit?.dias_credito ?? 15,
      };
    });
    return computeCxcAging(inputs);
  }, [cuentasPorCobrar, creditMap]);

  if (aging.clientes.length === 0) return null;

  const handleSendCollectionWhatsApp = async (
    clienteNombre: string,
    telefono: string | null | undefined,
    saldoTotal: number
  ) => {
    if (!telefono) {
      toast.info("Este cliente no tiene teléfono registrado.");
      return;
    }
    const text = `Hola ${clienteNombre}, te compartimos tu estado de cuenta en ${empresa?.nombre_comercial || "nuestro taller"}. Saldo pendiente: $${saldoTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN. Quedamos a tus órdenes para coordinar el pago.`;
    try {
      const res = await fetch("/api/integrations/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_message", toPhone: telefono, text }),
      });
      const json = await res.json();
      if (res.ok && json.ok && json.mode === "META_WABA_CLOUD") {
        toast.success("Recordatorio de cobranza enviado por WhatsApp Cloud API.");
      } else if (json.waMeUrl || json.fallbackWaMeUrl) {
        window.open(json.waMeUrl || json.fallbackWaMeUrl, "_blank", "noopener,noreferrer");
      } else {
        const clean = telefono.replace(/\D/g, "");
        window.open(
          `https://wa.me/${clean.startsWith("52") ? clean : `52${clean}`}?text=${encodeURIComponent(text)}`,
          "_blank",
          "noopener,noreferrer"
        );
      }
    } catch {
      const clean = telefono.replace(/\D/g, "");
      window.open(
        `https://wa.me/${clean.startsWith("52") ? clean : `52${clean}`}?text=${encodeURIComponent(text)}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Building2 className="h-5 w-5 text-indigo-600 shrink-0" />
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Antigüedad de Saldos CxC — Clientes y Flotillas ({aging.clientes.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Control de crédito, vencimientos y recordatorio de cobranza por WhatsApp
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px] font-mono">
          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-bold text-emerald-800">
            Vigente: ${aging.totalVigente.toLocaleString("es-MX")}
          </span>
          <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 font-bold text-amber-800">
            Por vencer: ${aging.totalPorVencer.toLocaleString("es-MX")}
          </span>
          <span className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 font-bold text-rose-800">
            Vencido: ${aging.totalVencido.toLocaleString("es-MX")}
          </span>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {aging.clientes.slice(0, 10).map((cli) => (
          <div
            key={cli.clienteId}
            className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-slate-900">{cli.clienteNombre}</span>
                {cli.creditoHabilitado && (
                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    Crédito {cli.diasCredito}d · Límite ${cli.limiteCredito.toLocaleString("es-MX")}
                  </span>
                )}
                {cli.excedeLimite && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                    <AlertCircle className="h-3 w-3" /> Límite excedido ({cli.utilizacionPct}%)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {cli.ordenes.length} orden(es) abiertas
                {cli.saldoVencido > 0
                  ? ` · Saldo vencido: $${cli.saldoVencido.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`
                  : " · Al corriente"}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <span className="font-mono text-sm font-black text-rose-700 mr-1">
                ${cli.saldoTotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </span>
              {cli.clienteTelefono && (
                <button
                  type="button"
                  onClick={() =>
                    void handleSendCollectionWhatsApp(
                      cli.clienteNombre,
                      cli.clienteTelefono,
                      cli.saldoTotal
                    )
                  }
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 text-xs font-bold text-emerald-800 cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Recordar Pago
                </button>
              )}
              {cli.ordenes[0] && (
                <button
                  type="button"
                  onClick={() => onLoadOrderInPos(cli.ordenes[0].ordenId)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-emerald-600 px-3 text-xs font-bold text-white cursor-pointer"
                >
                  <Wallet className="h-3.5 w-3.5" /> Abonar en POS
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
