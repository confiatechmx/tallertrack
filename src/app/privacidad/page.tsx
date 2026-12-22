import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function PrivacidadPage() {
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
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900">Aviso de Privacidad</h1>
            <p className="text-xs text-slate-500">
              Conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP) · Vigente 2026
            </p>
          </div>
        </div>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">1. Identidad del Responsable</h2>
            <p>
              <strong>TallerTrack</strong> (ecosistema <strong>ConfiaTech</strong>) es responsable del tratamiento de los datos personales de los talleres y representantes legales que contratan la plataforma. Para los datos de automovilistas registrados por cada taller (nombre, teléfono, placas, VIN e historial de servicio), TallerTrack actúa exclusivamente como <strong>Encargado del Tratamiento</strong> bajo instrucciones del taller suscriptor (Art. 50 del Reglamento de la LFPDPPP).
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">2. Datos Personales Recabados</h2>
            <p>
              Datos de identificación y contacto (nombre, correo electrónico, teléfono), datos fiscales (RFC, razón social, domicilio fiscal) y datos operativos del taller necesarios para la prestación del servicio SaaS, soporte técnico y facturación.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">3. Finalidades del Tratamiento</h2>
            <p>
              Proveer acceso seguro a la plataforma multi-tenant, ejecutar respaldos de continuidad operativa, gestionar facturación y soporte técnico, enviar avisos críticos de seguridad y cumplir obligaciones legales aplicables en México.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">4. Seguridad y Aislamiento</h2>
            <p>
              Todos los datos se almacenan con cifrado en tránsito (TLS) y en reposo, bajo aislamiento lógico estricto por organización mediante políticas de Row Level Security (RLS) en PostgreSQL.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">5. Derechos ARCO y Contacto</h2>
            <p>
              Puedes ejercer tus derechos de Acceso, Rectificación, Cancelación u Oposición (ARCO) enviando una solicitud al correo{" "}
              <a href="mailto:privacidad@tallertrack.com" className="text-[#1C3EFF] font-semibold hover:underline">
                privacidad@tallertrack.com
              </a>
              . Responderemos en un plazo máximo de 20 días hábiles conforme a la ley.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
