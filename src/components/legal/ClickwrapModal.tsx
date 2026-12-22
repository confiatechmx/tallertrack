"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/stripe";

export function ClickwrapModal() {
  const { empresa, perfil, isSuperAdmin } = useTenant();
  const [checking, setChecking] = useState(true);
  const [needsAcceptance, setNeedsAcceptance] = useState(false);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkAcceptance() {
      if (!perfil?.id || !empresa?.id || isSuperAdmin) {
        if (active) {
          setNeedsAcceptance(false);
          setChecking(false);
        }
        return;
      }

      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("terminos_aceptaciones")
          .select("id")
          .eq("user_id", perfil.id)
          .eq("version_terminos", CURRENT_TERMS_VERSION)
          .eq("version_privacidad", CURRENT_PRIVACY_VERSION)
          .maybeSingle();

        if (!active) return;
        if (error) {
          // Degradación elegante: nunca bloquear operación crítica si la tabla aún no responde
          setNeedsAcceptance(false);
        } else {
          setNeedsAcceptance(!data);
        }
      } catch {
        if (active) setNeedsAcceptance(false);
      } finally {
        if (active) setChecking(false);
      }
    }

    checkAcceptance();
    return () => {
      active = false;
    };
  }, [perfil?.id, empresa?.id, isSuperAdmin]);

  const handleAccept = async () => {
    if (!checked || !perfil?.id || !empresa?.id) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("terminos_aceptaciones").insert({
        empresa_id: empresa.id,
        user_id: perfil.id,
        version_terminos: CURRENT_TERMS_VERSION,
        version_privacidad: CURRENT_PRIVACY_VERSION,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      });

      if (error && !error.message?.toLowerCase().includes("duplicate")) {
        throw error;
      }

      setNeedsAcceptance(false);
      toast.success("Términos aceptados correctamente.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "No se pudo registrar tu aceptación.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (checking || !needsAcceptance) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Actualización de Términos y Privacidad
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Versión vigente <span className="font-mono">{CURRENT_TERMS_VERSION}</span>
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Para continuar operando en{" "}
          <strong className="text-slate-900">{empresa?.nombre_comercial || "TallerTrack"}</strong>,
          confirma que has leído y aceptas nuestros{" "}
          <Link href="/terminos" target="_blank" className="text-primary font-semibold hover:underline">
            Términos de Servicio
          </Link>{" "}
          y nuestro{" "}
          <Link href="/privacidad" target="_blank" className="text-primary font-semibold hover:underline">
            Aviso de Privacidad
          </Link>{" "}
          (incluyendo protección de datos conforme a la LFPDPPP).
        </p>

        <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer min-h-[48px]">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#1C3EFF] shrink-0"
          />
          <span className="text-xs text-slate-700 leading-snug">
            He leído y acepto los Términos de Servicio y el Aviso de Privacidad de TallerTrack.
          </span>
        </label>

        <button
          type="button"
          disabled={!checked || saving}
          onClick={handleAccept}
          className="w-full min-h-[48px] rounded-lg bg-[#1C3EFF] hover:bg-[#1532D4] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          Aceptar y Continuar
        </button>
      </div>
    </div>
  );
}
