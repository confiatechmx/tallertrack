import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export default function TerminosPage() {
  return (
    <main className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C3EFF] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al inicio
        </Link>

        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="h-10 w-10 rounded-xl bg-[#1C3EFF]/10 text-[#1C3EFF] flex items-center justify-center">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900">Términos de Servicio (SaaS B2B)</h1>
            <p className="text-xs text-slate-500">
              Condiciones generales de suscripción y uso de la plataforma TallerTrack · México · 2026
            </p>
          </div>
        </div>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">1. Objeto del Servicio</h2>
            <p>
              TallerTrack otorga al taller suscriptor una licencia no exclusiva, revocable e intransferible para acceder a la plataforma SaaS de gestión operativa, recepción vehicular, inventario, caja POS y reportes conforme al plan contratado.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">2. Propiedad de los Datos</h2>
            <p>
              Todos los datos operativos, clientes, vehículos, órdenes, inventarios y registros financieros ingresados por el taller pertenecen íntegramente al taller. Al término de la relación comercial, el suscriptor contará con una ventana de exportación de sus datos.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">3. Suscripción, Pagos y Mora</h2>
            <p>
              Los planes se facturan de manera mensual o anual por adelantado en MXN más IVA. La cuota única de implementación (Setup Fee) no es reembolsable una vez iniciada la configuración. En caso de impago, el sistema otorga <strong>7 días naturales de gracia</strong>; posteriormente pasa a <strong>modo solo lectura</strong> y, al día 30, a suspensión temporal hasta su regularización.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">4. Integraciones de Terceros y Uso Justo</h2>
            <p>
              TallerTrack no es responsable por interrupciones, bloqueos de cuentas o cambios de tarifas de terceros (Meta/WhatsApp, SAT/PAC, pasarelas de pago o bancos). Cada plan incluye límites razonables de almacenamiento (Fair Use) para evidencias fotográficas y comprobantes.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">5. Cumplimiento PROFECO y Fiscal</h2>
            <p>
              Las plantillas de términos y garantías sugeridas (NOM-174-SCFI-2007) son referenciales. Cada taller es responsable de validar sus propias cláusulas, su registro RPCA ante PROFECO y la exactitud fiscal de sus comprobantes.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
