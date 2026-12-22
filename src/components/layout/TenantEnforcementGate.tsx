"use client";

import React, { useState } from "react";
import { LifeBuoy, X, Send, CheckCircle2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { useTenant } from "@/context/TenantContext";
import { createClient } from "@/lib/supabase/client";
import SuspendedTenantView from "@/components/hq/SuspendedTenantView";

export function TenantEnforcementGate({ children }: { children: React.ReactNode }) {
  const { empresa, perfil, isSuperAdmin } = useTenant();
  const pathname = usePathname();
  const [supportOpen, setSupportOpen] = useState(false);
  const [asunto, setAsunto] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [severidad, setSeveridad] = useState<"BAJA" | "MEDIA" | "ALTA" | "CRITICA">("MEDIA");
  const [sending, setSending] = useState(false);
  const [sentOk, setSentOk] = useState(false);

  // Enforcement real de Kill-Switch / Suspensión (excepto para SuperAdmin)
  const metaSub = (empresa?.custom_metadata as { suscripcion?: { estatus?: string } } | null)?.suscripcion;
  const isSuspended =
    !isSuperAdmin &&
    empresa &&
    (empresa.activo === false || metaSub?.estatus === "SUSPENDIDO");

  if (isSuspended && empresa) {
    return <SuspendedTenantView empresa={empresa} />;
  }

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresa?.id || !asunto.trim() || !descripcion.trim()) {
      toast.error("Completa el asunto y la descripción del problema.");
      return;
    }

    setSending(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("soporte_tickets").insert({
        empresa_id: empresa.id,
        user_id: perfil?.id || null,
        asunto: asunto.trim(),
        descripcion: descripcion.trim(),
        severidad,
        ruta_actual: pathname || "/",
        metadata: {
          user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
          user_rol: perfil?.rol || null,
        },
      });

      if (error) throw error;

      setSentOk(true);
      toast.success("Ticket enviado al equipo de soporte TallerTrack.");
      setTimeout(() => {
        setSupportOpen(false);
        setSentOk(false);
        setAsunto("");
        setDescripcion("");
        setSeveridad("MEDIA");
      }, 1200);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "No se pudo enviar el ticket.";
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {children}

      {/* Botón flotante discreto de Soporte In-App */}
      {empresa?.id && pathname !== "/hq" && (
        <div className="fixed bottom-18 right-4 md:bottom-5 md:right-5 z-40 print:hidden">
          {!supportOpen ? (
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              aria-label="Abrir soporte técnico TallerTrack"
              className="flex items-center gap-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 text-xs font-semibold shadow-lg border border-slate-700/80 transition-all cursor-pointer"
            >
              <LifeBuoy className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Soporte</span>
            </button>
          ) : (
            <div className="w-[calc(100vw-2rem)] sm:w-88 rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
                <div className="flex items-center gap-2">
                  <LifeBuoy className="h-4 w-4 text-sky-400" />
                  <span className="text-xs font-bold">Soporte TallerTrack</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSupportOpen(false)}
                  className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                  aria-label="Cerrar soporte"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {sentOk ? (
                <div className="p-6 text-center space-y-2">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                  <p className="text-sm font-bold text-slate-900">¡Ticket recibido!</p>
                  <p className="text-xs text-slate-500">Nuestro equipo revisará el contexto de tu pantalla.</p>
                </div>
              ) : (
                <form onSubmit={handleSubmitTicket} className="p-4 space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Asunto</label>
                    <input
                      type="text"
                      value={asunto}
                      onChange={(e) => setAsunto(e.target.value)}
                      placeholder="Ej. Error al cerrar corte Z"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/30"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Prioridad</label>
                    <select
                      value={severidad}
                      onChange={(e) => setSeveridad(e.target.value as typeof severidad)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      <option value="BAJA">Baja (duda general)</option>
                      <option value="MEDIA">Media (ajuste o detalle)</option>
                      <option value="ALTA">Alta (afecta operación)</option>
                      <option value="CRITICA">Crítica (caja o recepción detenida)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Detalle</label>
                    <textarea
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      rows={3}
                      placeholder="Cuéntanos brevemente qué pasó. Adjuntaremos tu pantalla actual automáticamente."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                      required
                    />
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Contexto adjunto: <span className="font-mono">{pathname || "/"}</span>
                  </p>
                  <button
                    type="submit"
                    disabled={sending}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#1C3EFF] hover:bg-[#1632CC] disabled:opacity-60 text-white text-xs font-bold py-2.5 transition-colors cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? "Enviando..." : "Enviar ticket a soporte"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
