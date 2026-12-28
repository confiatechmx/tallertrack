"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

interface MercadoPagoPointBridgeProps {
  amountMxn: number;
  ordenId?: string;
  folio?: string | number;
  onApproved: (paymentRef: string) => void;
}

interface PosConfigSummary {
  connected: boolean;
  deviceId?: string;
  deviceName?: string;
}

export function MercadoPagoPointBridge({
  amountMxn,
  ordenId,
  folio,
  onApproved,
}: MercadoPagoPointBridgeProps) {
  const [config, setConfig] = useState<PosConfigSummary | null>(null);
  const [sending, setSending] = useState(false);
  const [intentId, setIntentId] = useState<string | null>(null);
  const [intentState, setIntentState] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inFlightRef = useRef(false);
  const consecutiveErrorsRef = useRef(0);
  const pollStartedAtRef = useRef(0);

  useEffect(() => {
    let active = true;
    fetch("/api/integrations/pos")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const devId = json.deviceId || json.integration?.config_publica?.device_id || "";
        const devName = json.deviceName || json.integration?.config_publica?.device_name || devId;
        const status = json.estatus || json.integration?.estatus || "NO_CONFIGURADO";
        setConfig({
          connected: status === "CONECTADO" && Boolean(devId),
          deviceId: devId,
          deviceName: devName,
        });
      })
      .catch(() => {
        if (active) setConfig({ connected: false });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const checkIntentStatus = async (targetIntentId: string, silent = false) => {
    if (inFlightRef.current) return;
    if (silent && pollStartedAtRef.current > 0 && Date.now() - pollStartedAtRef.current > 90_000) {
      stopPolling();
      toast.warning("Tiempo de espera agotado en Terminal Point. Verifica en la terminal o captura el folio manualmente.");
      return;
    }
    inFlightRef.current = true;
    if (!silent) setChecking(true);
    try {
      const res = await fetch("/api/integrations/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_status", intentId: targetIntentId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        consecutiveErrorsRef.current += 1;
        if (!silent) {
          toast.error(json.error || "No se pudo consultar la terminal.");
        } else if (consecutiveErrorsRef.current >= 3) {
          stopPolling();
          toast.error("Se perdió comunicación con Mercado Pago Point. Puedes verificar manualmente o capturar el folio.");
        }
        return;
      }
      consecutiveErrorsRef.current = 0;

      const st = String(json.status || "OPEN").toUpperCase();
      setIntentState(st);

      if (st === "FINISHED" || st === "APPROVED") {
        stopPolling();
        const ref = String(json.paymentId || targetIntentId);
        onApproved(ref);
        toast.success(`Cobro aprobado en Terminal Point (Folio ${ref}).`);
      } else if (st === "CANCELED" || st === "ABANDONED" || st === "ERROR") {
        stopPolling();
        toast.error(`Cobro ${st.toLowerCase()} en la terminal.`);
        setIntentId(null);
      }
    } catch {
      consecutiveErrorsRef.current += 1;
      if (consecutiveErrorsRef.current >= 3) {
        stopPolling();
        toast.error("Error de red consultando la terminal Point.");
      }
    } finally {
      inFlightRef.current = false;
      if (!silent) setChecking(false);
    }
  };

  const handleSendToTerminal = async () => {
    if (amountMxn <= 0) {
      toast.error("Ingresa un monto válido mayor a $0.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/integrations/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_to_terminal",
          amountMxn,
          ordenId: ordenId || "pos",
          folio: String(folio || "0"),
          description: `Orden #${folio || "POS"}`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.intentId) {
        toast.error(json.error || "No se pudo enviar el cobro a la terminal Point.");
        return;
      }

      setIntentId(json.intentId);
      setIntentState(String(json.status || "OPEN").toUpperCase());
      toast.success("Monto enviado a tu terminal Mercado Pago Point. Pide al cliente acercar su tarjeta.");

      stopPolling();
      consecutiveErrorsRef.current = 0;
      pollStartedAtRef.current = Date.now();
      pollRef.current = setInterval(() => {
        void checkIntentStatus(json.intentId, true);
      }, 3500);
    } catch {
      toast.error("Error de red al conectar con Mercado Pago Point.");
    } finally {
      setSending(false);
    }
  };

  const handleCancelIntent = async () => {
    if (!intentId) return;
    stopPolling();
    try {
      const res = await fetch("/api/integrations/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_intent", intentId }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        toast.info("Cobro cancelado en la terminal.");
        setIntentId(null);
        setIntentState(null);
      } else {
        toast.warning(
          json.error || "No se pudo confirmar la cancelación en la terminal física. Cancela manualmente en el dispositivo Point."
        );
      }
    } catch {
      toast.warning("Error de red al cancelar. Verifica y cancela manualmente en la terminal Point.");
    }
  };

  if (!config?.connected) {
    return (
      <div className="text-[10px] text-slate-500 bg-slate-100/70 p-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-slate-600">
          <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          Comisión bancaria absorbida en back-office · Captura manual de folio
        </span>
        <Link
          href="/configuracion"
          className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
        >
          Conectar Terminal Point →
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-sky-700 shrink-0" />
          <div>
            <p className="text-xs font-bold text-sky-950">
              Mercado Pago Point · {config.deviceName}
            </p>
            <p className="text-[10px] text-sky-700">
              Envía el cobro directo a la terminal física sin teclear el monto
            </p>
          </div>
        </div>
        {intentState === "FINISHED" || intentState === "APPROVED" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
            <CheckCircle2 className="h-3 w-3" /> Aprobado
          </span>
        ) : null}
      </div>

      {!intentId ? (
        <button
          type="button"
          disabled={sending || amountMxn <= 0}
          onClick={handleSendToTerminal}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-50 active:scale-95 transition-all cursor-pointer"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
          Enviar ${amountMxn.toLocaleString("es-MX", { minimumFractionDigits: 2 })} a Terminal Point
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[160px] rounded-lg bg-white border border-sky-200 px-3 py-2 text-xs">
            <span className="text-slate-500 block text-[10px]">Estado en terminal:</span>
            <span className="font-bold text-sky-900 inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
              {intentState || "ESPERANDO TARJETA"}
            </span>
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={() => checkIntentStatus(intentId)}
            className="min-h-[44px] px-3 rounded-lg border border-sky-300 bg-white text-xs font-bold text-sky-800 inline-flex items-center gap-1.5 hover:bg-sky-100 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            Verificar
          </button>
          <button
            type="button"
            onClick={handleCancelIntent}
            className="min-h-[44px] px-3 rounded-lg border border-rose-200 bg-rose-50 text-xs font-bold text-rose-700 inline-flex items-center gap-1.5 hover:bg-rose-100 cursor-pointer"
          >
            <XCircle className="h-3.5 w-3.5" />
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}
