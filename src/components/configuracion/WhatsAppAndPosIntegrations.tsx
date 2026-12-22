"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { toast } from "sonner";
import type { TerminalDevice } from "@/lib/paymentTerminal";

export function WhatsAppAndPosIntegrations() {
  // WhatsApp Dual state
  const [waMode, setWaMode] = useState<"WA_ME_MANUAL" | "META_WABA_CLOUD">("WA_ME_MANUAL");
  const [waPhoneId, setWaPhoneId] = useState("");
  const [waWabaId, setWaWabaId] = useState("");
  const [waDisplayPhone, setWaDisplayPhone] = useState("");
  const [waToken, setWaToken] = useState("");
  const [savingWa, setSavingWa] = useState(false);

  // Mercado Pago Point state
  const [mpStatus, setMpStatus] = useState<string>("NO_CONFIGURADO");
  const [mpToken, setMpToken] = useState("");
  const [mpDeviceId, setMpDeviceId] = useState("");
  const [mpDeviceName, setMpDeviceName] = useState("");
  const [mpDevices, setMpDevices] = useState<TerminalDevice[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [savingMp, setSavingMp] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [waRes, mpRes] = await Promise.all([
        fetch("/api/integrations/whatsapp"),
        fetch("/api/integrations/pos"),
      ]);
      if (waRes.ok) {
        const w = await waRes.json();
        setWaMode(w.mode === "META_WABA_CLOUD" ? "META_WABA_CLOUD" : "WA_ME_MANUAL");
        setWaPhoneId(w.phoneNumberId || "");
        setWaWabaId(w.wabaId || "");
        setWaDisplayPhone(w.displayPhone || "");
      }
      if (mpRes.ok) {
        const m = await mpRes.json();
        setMpStatus(m.estatus || "NO_CONFIGURADO");
        setMpDeviceId(m.deviceId || "");
        setMpDeviceName(m.deviceName || "");
      }
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWa(true);
    try {
      const res = await fetch("/api/integrations/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_config",
          phoneNumberId: waPhoneId,
          wabaId: waWabaId,
          displayPhone: waDisplayPhone,
          accessToken: waToken,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudo conectar WhatsApp Cloud API.");
        return;
      }
      toast.success("WhatsApp Cloud API conectado para tu taller.");
      setWaToken("");
      await loadAll();
    } finally {
      setSavingWa(false);
    }
  };

  const handleDisconnectWhatsApp = async () => {
    setSavingWa(true);
    try {
      const res = await fetch("/api/integrations/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      if (res.ok) {
        toast.info("WhatsApp regresó al modo manual wa.me ($0).");
        await loadAll();
      }
    } finally {
      setSavingWa(false);
    }
  };

  const handleFetchDevices = async () => {
    setLoadingDevices(true);
    try {
      const res = await fetch("/api/integrations/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list_devices", accessToken: mpToken }),
      });
      const json = (await res.json()) as { ok?: boolean; devices?: TerminalDevice[]; error?: string };
      if (!res.ok || !json.ok) {
        toast.error(json.error || "No se pudieron consultar tus terminales Point.");
        return;
      }
      setMpDevices(json.devices || []);
      if (json.devices && json.devices.length > 0 && !mpDeviceId) {
        setMpDeviceId(json.devices[0].id);
        setMpDeviceName(json.devices[0].name);
      }
      toast.success(`Se encontraron ${json.devices?.length || 0} terminal(es) Point.`);
    } finally {
      setLoadingDevices(false);
    }
  };

  const handleSaveMpPoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMp(true);
    try {
      const res = await fetch("/api/integrations/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_config",
          accessToken: mpToken,
          deviceId: mpDeviceId,
          deviceName: mpDeviceName,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(json.error || "No se pudo guardar la terminal Point.");
        return;
      }
      toast.success("Terminal Mercado Pago Point vinculada a Caja POS.");
      setMpToken("");
      await loadAll();
    } finally {
      setSavingMp(false);
    }
  };

  const handleDisconnectMp = async () => {
    setSavingMp(true);
    try {
      const res = await fetch("/api/integrations/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      if (res.ok) {
        toast.info("Terminal Mercado Pago Point desvinculada.");
        setMpDevices([]);
        await loadAll();
      }
    } finally {
      setSavingMp(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* 1. WHATSAPP MODELO DUAL SELF-SERVE */}
      <form
        onSubmit={handleSaveWhatsApp}
        className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                WhatsApp Business (Modelo Dual)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Modo Starter usa <span className="font-mono">wa.me/</span> ($0). Conecta tu WABA de Meta para envío automático desde <span className="font-mono">/mensajes</span>.
              </p>
            </div>
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                waMode === "META_WABA_CLOUD"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {waMode === "META_WABA_CLOUD" ? "WABA Conectado" : "wa.me Manual"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Phone Number ID (Meta) *
              </label>
              <input
                type="text"
                required
                value={waPhoneId}
                onChange={(e) => setWaPhoneId(e.target.value)}
                placeholder="Ej. 109283746512345"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                WABA ID (Opcional)
              </label>
              <input
                type="text"
                value={waWabaId}
                onChange={(e) => setWaWabaId(e.target.value)}
                placeholder="Ej. 209384756123456"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Número Visible del Taller
              </label>
              <input
                type="text"
                value={waDisplayPhone}
                onChange={(e) => setWaDisplayPhone(e.target.value)}
                placeholder="Ej. +52 667 123 4567"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Access Token (Meta) *
              </label>
              <input
                type="password"
                required={waMode !== "META_WABA_CLOUD"}
                value={waToken}
                onChange={(e) => setWaToken(e.target.value)}
                placeholder="EAAG..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {waMode === "META_WABA_CLOUD" ? (
            <button
              type="button"
              disabled={savingWa}
              onClick={handleDisconnectWhatsApp}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Unplug className="w-3.5 h-3.5" />
              Volver a wa.me
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Token guardado solo en bóveda server-side.
            </span>
          )}

          <button
            type="submit"
            disabled={savingWa}
            className="min-h-[44px] px-4 rounded-xl bg-[#1C3EFF] hover:bg-[#1532D4] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {savingWa && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Guardar WhatsApp WABA
          </button>
        </div>
      </form>

      {/* 2. TERMINAL POS MERCADO PAGO POINT */}
      <form
        onSubmit={handleSaveMpPoint}
        className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-sky-600" />
                Terminal POS — Mercado Pago Point
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Envía el monto desde Caja directo a tu terminal física Point y concilia automáticamente el folio aprobado.
              </p>
            </div>
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                mpStatus === "CONECTADO"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
            >
              {mpStatus === "CONECTADO" ? "Conectada" : "Sin vincular"}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Access Token de Mercado Pago (Producción)
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={mpToken}
                  onChange={(e) => setMpToken(e.target.value)}
                  placeholder="APP_USR-..."
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <button
                  type="button"
                  disabled={loadingDevices}
                  onClick={handleFetchDevices}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {loadingDevices ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Buscar Point
                </button>
              </div>
            </div>

            {mpDevices.length > 0 ? (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Selecciona tu terminal Point
                </label>
                <select
                  value={mpDeviceId}
                  onChange={(e) => {
                    const dev = mpDevices.find((d) => d.id === e.target.value);
                    setMpDeviceId(e.target.value);
                    setMpDeviceName(dev?.name || e.target.value);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono bg-white"
                >
                  {mpDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id}) · {d.operatingMode}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Device ID de Terminal Point *
                </label>
                <input
                  type="text"
                  required
                  value={mpDeviceId}
                  onChange={(e) => setMpDeviceId(e.target.value)}
                  placeholder="Ej. PAX_A910__SMARTPOS123456"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            )}

            {mpStatus === "CONECTADO" && mpDeviceId && (
              <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Terminal activa: <strong className="font-mono">{mpDeviceName || mpDeviceId}</strong>
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {mpStatus === "CONECTADO" ? (
            <button
              type="button"
              disabled={savingMp}
              onClick={handleDisconnectMp}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Unplug className="w-3.5 h-3.5" />
              Desvincular
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              Adaptador #1 · Arquitectura lista para Clip / Getnet / BBVA.
            </span>
          )}

          <button
            type="submit"
            disabled={savingMp}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {savingMp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Vincular Terminal Point
          </button>
        </div>
      </form>
    </div>
  );
}
