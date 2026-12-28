"use client";

import React, { useEffect, useState } from "react";
import { Layers, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import {
  InsumosKitsService,
  type KitConItems,
} from "@/services/insumosKitsService";
import {
  calculateKitTotals,
  calculateShopSuppliesCharge,
  type ShopSuppliesConfig,
} from "@/lib/insumosKitsEngine";

interface ApplyKitAndSuppliesBarProps {
  empresaId: string;
  ordenId: string;
  laborSubtotal: number;
  existingParts?: Array<{ proveedor?: string | null; nombre?: string | null }>;
  onApplied: () => Promise<void> | void;
}

export function ApplyKitAndSuppliesBar({
  empresaId,
  ordenId,
  laborSubtotal,
  existingParts = [],
  onApplied,
}: ApplyKitAndSuppliesBarProps) {
  const [kits, setKits] = useState<KitConItems[]>([]);
  const [selectedKitId, setSelectedKitId] = useState("");
  const [applyingKit, setApplyingKit] = useState(false);
  const [addingSupplies, setAddingSupplies] = useState(false);
  const [suppliesConfig, setSuppliesConfig] = useState<ShopSuppliesConfig>({
    enabled: false,
    pct: 5,
    maxMxn: 250,
    label: "Insumos de taller (Shop Supplies)",
  });

  useEffect(() => {
    if (!empresaId) return;
    let active = true;
    const supabase = createClient();

    Promise.all([
      InsumosKitsService.listarKits(empresaId),
      supabase
        .from("tenant_settings")
        .select(
          "shop_supplies_enabled, shop_supplies_pct, shop_supplies_max_mxn, shop_supplies_label"
        )
        .eq("empresa_id", empresaId)
        .maybeSingle(),
    ]).then(([kitsRes, settingsRes]) => {
      if (!active) return;
      setKits(kitsRes.data);
      if (kitsRes.data[0]) setSelectedKitId(kitsRes.data[0].id);
      if (settingsRes.data) {
        setSuppliesConfig({
          enabled: Boolean(settingsRes.data.shop_supplies_enabled),
          pct: Number(settingsRes.data.shop_supplies_pct ?? 5),
          maxMxn: Number(settingsRes.data.shop_supplies_max_mxn ?? 250),
          label: settingsRes.data.shop_supplies_label || "Insumos de taller (Shop Supplies)",
        });
      }
    });

    return () => {
      active = false;
    };
  }, [empresaId]);

  const suppliesCharge = calculateShopSuppliesCharge(laborSubtotal, suppliesConfig);
  const alreadyHasSupplies = existingParts.some(
    (p) =>
      p.proveedor === "Taller (Shop Supplies)" ||
      String(p.nombre || "").toLowerCase() === suppliesCharge.label.toLowerCase()
  );

  if (kits.length === 0 && !suppliesCharge.applicable) {
    return null;
  }

  const handleApplyKit = async () => {
    const kit = kits.find((k) => k.id === selectedKitId);
    if (!kit) return;
    setApplyingKit(true);
    try {
      const res = await InsumosKitsService.aplicarKitAOrden({
        empresaId,
        ordenId,
        kit,
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo aplicar el kit.");
        return;
      }
      toast.success(`Kit "${kit.nombre}" aplicado (${res.itemsAdded} partidas cargadas).`);
      if (res.stockWarnings.length > 0) {
        toast.warning(`Aviso de almacén: ${res.stockWarnings.join(" · ")}`);
      }
      await onApplied();
    } finally {
      setApplyingKit(false);
    }
  };

  const handleAddShopSupplies = async () => {
    if (!suppliesCharge.applicable || suppliesCharge.amount <= 0 || alreadyHasSupplies) return;
    setAddingSupplies(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("orden_servicio_refacciones").insert({
        empresa_id: empresaId,
        orden_servicio_id: ordenId,
        nombre: suppliesCharge.label,
        proveedor: "Taller (Shop Supplies)",
        cantidad: 1,
        costo_unitario: 0,
        precio_unitario: suppliesCharge.amount,
        subtotal: suppliesCharge.amount,
        estatus_aprobacion: "Aprobado",
        paquete_operacion: "Insumos de Taller",
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(
        `${suppliesCharge.label} agregado ($${suppliesCharge.amount.toLocaleString("es-MX")} MXN).`
      );
      await onApplied();
    } finally {
      setAddingSupplies(false);
    }
  };

  return (
    <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
      {kits.length > 0 && (
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-900">
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
            Kit Rápido:
          </span>
          <select
            value={selectedKitId}
            onChange={(e) => setSelectedKitId(e.target.value)}
            className="min-h-[40px] flex-1 min-w-[180px] rounded-lg border border-indigo-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
          >
            {kits.map((k) => {
              const t = calculateKitTotals(k.kit_servicio_items || [], k.precio_paquete_sugerido);
              return (
                <option key={k.id} value={k.id}>
                  {k.nombre} (${t.totalVenta.toLocaleString("es-MX")})
                </option>
              );
            })}
          </select>
          <button
            type="button"
            disabled={applyingKit || !selectedKitId}
            onClick={() => void handleApplyKit()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer active:scale-95"
          >
            {applyingKit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Aplicar Kit
          </button>
        </div>
      )}

      {suppliesCharge.applicable && (
        <button
          type="button"
          disabled={addingSupplies || alreadyHasSupplies}
          onClick={() => void handleAddShopSupplies()}
          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold shrink-0 ${
            alreadyHasSupplies
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 cursor-default"
              : "border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 disabled:opacity-50 cursor-pointer active:scale-95"
          }`}
        >
          {addingSupplies ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {alreadyHasSupplies
            ? "Shop Supplies incluido ✓"
            : `+ Shop Supplies ($${suppliesCharge.amount.toLocaleString("es-MX")}${suppliesCharge.capped ? " tope" : ` · ${suppliesConfig.pct}%`})`}
        </button>
      )}
    </div>
  );
}
