"use client";

import React, { useState } from "react";
import { Building2, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { CxcCxpService } from "@/services/cxcCxpService";

const ADMIN_ROLES = new Set([
  "admin",
  "administrador",
  "owner",
  "dueño",
  "dueno",
  "gerente",
  "superadmin",
  "super_admin",
]);

interface ClienteCreditoCardProps {
  empresaId: string;
  clienteId: string;
  initialCreditoHabilitado?: boolean;
  initialLimiteCredito?: number;
  initialDiasCredito?: number;
  onUpdated?: () => void;
}

export function ClienteCreditoCard({
  empresaId,
  clienteId,
  initialCreditoHabilitado = false,
  initialLimiteCredito = 0,
  initialDiasCredito = 15,
  onUpdated,
}: ClienteCreditoCardProps) {
  const { perfil } = useTenant();
  const isAdmin = ADMIN_ROLES.has(String(perfil?.rol || "").trim().toLowerCase());
  const [habilitado, setHabilitado] = useState(Boolean(initialCreditoHabilitado));
  const [limite, setLimite] = useState(String(initialLimiteCredito || 0));
  const [dias, setDias] = useState(String(initialDiasCredito || 15));
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await CxcCxpService.actualizarCreditoCliente({
        empresaId,
        clienteId,
        creditoHabilitado: habilitado,
        limiteCredito: Number(limite) || 0,
        diasCredito: Number(dias) || 15,
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo actualizar la línea de crédito.");
        return;
      }
      toast.success("Política de crédito CxC guardada.");
      onUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1.5">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-indigo-600" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
            Línea de Crédito / Flotilla (CxC)
          </h3>
        </div>
        <p className="text-xs text-slate-600">
          {habilitado
            ? `Crédito activo: límite $${Number(limite || 0).toLocaleString("es-MX")} MXN a ${dias} días.`
            : "Sin línea de crédito habilitada (pago de contado)."}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-indigo-600" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
            Línea de Crédito / Flotilla (CxC)
          </h3>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={habilitado}
            onChange={(e) => setHabilitado(e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          Habilitar crédito
        </label>
      </div>

      {habilitado && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Límite de Crédito ($ MXN)
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={limite}
              onChange={(e) => setLimite(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Plazo de Pago (Días)
            </label>
            <select
              value={dias}
              onChange={(e) => setDias(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
            >
              <option value="7">7 días</option>
              <option value="15">15 días</option>
              <option value="30">30 días</option>
              <option value="45">45 días</option>
              <option value="60">60 días</option>
            </select>
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Guardar Crédito
        </button>
      </div>
    </form>
  );
}
