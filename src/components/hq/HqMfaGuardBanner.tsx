"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, KeyRound, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";

type MfaState = "loading" | "aal2_verified" | "aal1_needs_verify" | "not_enrolled";

export default function HqMfaGuardBanner() {
  const [mfaState, setMfaState] = useState<MfaState>("loading");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPanel, setShowPanel] = useState(false);

  const checkMfa = async () => {
    try {
      const supabase = createClient();
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verifiedTotp = factors?.totp?.find((f) => f.status === "verified");

      if (aalData?.currentLevel === "aal2") {
        setMfaState("aal2_verified");
        setFactorId(verifiedTotp?.id || null);
        setShowPanel(false);
      } else if (verifiedTotp) {
        setMfaState("aal1_needs_verify");
        setFactorId(verifiedTotp.id);
        setShowPanel(true); // Bloquear vista HQ hasta verificar código TOTP (AAL2)
      } else {
        setMfaState("not_enrolled");
      }
    } catch {
      setMfaState("not_enrolled");
    }
  };

  useEffect(() => {
    void checkMfa();
  }, []);

  const handleEnroll = async () => {
    try {
      setBusy(true);
      const supabase = createClient();
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "TallerTrack HQ SuperAdmin",
      });
      if (error) throw error;
      setFactorId(data.id);
      setQrSvg(data.totp.qr_code);
      setShowPanel(true);
    } catch (e: unknown) {
      toast.error("No se pudo iniciar enrolamiento 2FA: " + (e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId || code.trim().length < 6) return;
    try {
      setBusy(true);
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: code.trim(),
      });
      if (error) throw error;
      toast.success("Sesión HQ verificada con 2FA (AAL2).");
      setQrSvg(null);
      setCode("");
      setShowPanel(false);
      await checkMfa();
    } catch (e: unknown) {
      toast.error("Código 2FA inválido: " + (e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  };

  if (mfaState === "loading") return null;

  if (mfaState === "aal2_verified") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
        <ShieldCheck className="h-3.5 w-3.5" />
        2FA Verificado (AAL2)
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => (mfaState === "not_enrolled" && !qrSvg ? handleEnroll() : setShowPanel((v) => !v))}
        disabled={busy}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
        <span>{mfaState === "aal1_needs_verify" ? "Verificar 2FA" : "Activar 2FA HQ"}</span>
      </button>

      {showPanel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-6 space-y-4 text-slate-100 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-5 w-5 text-amber-400" />
              <h3 className="text-sm font-bold text-white">
                {qrSvg ? "Configurar 2FA SuperAdmin (TOTP)" : "Verificación 2FA Obligatoria (AAL2)"}
              </h3>
            </div>
            {mfaState === "aal1_needs_verify" && !qrSvg && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Tu cuenta SuperAdmin tiene 2FA activo. Ingresa el código de 6 dígitos de tu app autenticadora para desbloquear Control Plane HQ.
              </p>
            )}

            {qrSvg && (
              <div className="flex flex-col items-center gap-2 bg-white p-4 rounded-xl">
                <img src={qrSvg} alt="QR 2FA TallerTrack HQ" className="w-40 h-40" />
                <p className="text-[11px] text-slate-600 text-center">
                  Escanea este QR con Google Authenticator o 1Password y escribe el código de 6 dígitos.
                </p>
              </div>
            )}

            <form onSubmit={handleVerify} className="space-y-3">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-center font-mono text-lg tracking-widest text-white focus:outline-none focus:border-blue-500"
              />
              <div className="flex items-center gap-2">
                {mfaState === "aal1_needs_verify" ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const supabase = createClient();
                      await supabase.auth.signOut();
                      window.location.href = "/login";
                    }}
                    className="flex-1 py-2 rounded-xl border border-rose-500/40 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Cerrar sesión
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowPanel(false)}
                    className="flex-1 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Cerrar
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy || code.length < 6}
                  className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                >
                  {busy ? "Verificando..." : "Confirmar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
