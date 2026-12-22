import { createCompany } from './actions'
import { Building2, Wrench, Disc3, Layers } from 'lucide-react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>
}) {
  const resolvedParams = await searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Si ya tiene perfil, lo mandamos al dashboard
  const { data: perfil } = await supabase
    .from('perfiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()
  if (perfil) {
    redirect('/tablero')
  }

  return (
    <div className="flex-1 flex flex-col w-full px-5 sm:max-w-lg justify-center gap-2 mx-auto min-h-screen bg-slate-50 py-10">
      <div className="flex flex-col items-center justify-center mb-6 gap-3">
        <div className="w-14 h-14 bg-[#1C3EFF]/10 text-[#1C3EFF] rounded-2xl flex items-center justify-center shadow-sm">
          <Building2 size={28} strokeWidth={2} />
        </div>
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Bienvenido a TallerTrack
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Personaliza tu espacio de trabajo en menos de 2 minutos
          </p>
        </div>
      </div>

      <form className="flex flex-col w-full gap-5 text-foreground bg-white p-6 sm:p-8 rounded-2xl shadow-sm border border-slate-200">
        {/* Paso 1: Datos básicos */}
        <div className="space-y-3">
          <p className="text-[11px] font-bold text-[#1C3EFF] uppercase tracking-wider">
            Paso 1 · Identidad de tu Taller
          </p>
          <div>
            <label
              className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 block"
              htmlFor="nombre"
            >
              Tu Nombre Completo
            </label>
            <input
              id="nombre"
              className="border border-slate-200 focus:border-[#1C3EFF] focus:ring-2 focus:ring-[#1C3EFF]/20 rounded-xl bg-slate-50 text-sm p-3 w-full transition-all text-slate-900 outline-none font-medium"
              name="nombre"
              placeholder="Ej. Carlos Mendoza"
              required
            />
          </div>

          <div>
            <label
              className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 block"
              htmlFor="empresa"
            >
              Nombre de tu Taller / Empresa
            </label>
            <input
              id="empresa"
              className="border border-slate-200 focus:border-[#1C3EFF] focus:ring-2 focus:ring-[#1C3EFF]/20 rounded-xl bg-slate-50 text-sm p-3 w-full transition-all text-slate-900 outline-none font-medium"
              name="empresa"
              placeholder="Ej. Centro Llantero del Norte"
              required
            />
          </div>
        </div>

        {/* Paso 2: Perfil de giro */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <p className="text-[11px] font-bold text-[#1C3EFF] uppercase tracking-wider">
            Paso 2 · Especialidad de tu Negocio
          </p>
          <div className="grid grid-cols-1 gap-2">
            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:border-[#1C3EFF]/50 cursor-pointer has-[:checked]:border-[#1C3EFF] has-[:checked]:bg-[#1C3EFF]/5">
              <input
                type="radio"
                name="business_profile"
                value="llantera_servicio_rapido"
                defaultChecked
                className="mt-1 accent-[#1C3EFF]"
              />
              <Disc3 className="h-4 w-4 text-[#1C3EFF] mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-bold text-slate-900 block">
                  Centro Llantero y Servicio Rápido
                </span>
                <span className="text-[11px] text-slate-500">
                  Llantas, alineación, balanceo, frenos y mostrador ágil.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:border-[#1C3EFF]/50 cursor-pointer has-[:checked]:border-[#1C3EFF] has-[:checked]:bg-[#1C3EFF]/5">
              <input
                type="radio"
                name="business_profile"
                value="mecanica_general"
                className="mt-1 accent-[#1C3EFF]"
              />
              <Wrench className="h-4 w-4 text-[#1C3EFF] mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-bold text-slate-900 block">
                  Taller Mecánico General
                </span>
                <span className="text-[11px] text-slate-500">
                  Diagnósticos, reparaciones mayores, refacciones y rampas.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:border-[#1C3EFF]/50 cursor-pointer has-[:checked]:border-[#1C3EFF] has-[:checked]:bg-[#1C3EFF]/5">
              <input
                type="radio"
                name="business_profile"
                value="hibrido"
                className="mt-1 accent-[#1C3EFF]"
              />
              <Layers className="h-4 w-4 text-[#1C3EFF] mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-bold text-slate-900 block">
                  Centro Automotriz Integral (Híbrido)
                </span>
                <span className="text-[11px] text-slate-500">
                  Combina llantera + mecánica general + mantenimiento preventivo.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Paso 3: Modo de Caja */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <p className="text-[11px] font-bold text-[#1C3EFF] uppercase tracking-wider">
            Paso 3 · Operación de Caja Mostrador
          </p>
          <select
            name="caja_mode"
            defaultValue="SIMPLE"
            className="border border-slate-200 focus:border-[#1C3EFF] rounded-xl bg-slate-50 text-sm p-3 w-full text-slate-900 outline-none font-medium"
          >
            <option value="SIMPLE">Caja Simple (1 fondo operativo de mostrador)</option>
            <option value="DUAL">Caja Dual (Fondo 1 Operativo + Fondo 2 Reserva)</option>
          </select>
        </div>

        <button
          formAction={createCompany}
          className="bg-[#1C3EFF] hover:bg-[#1632CC] text-white rounded-xl px-4 py-3.5 text-sm font-bold transition-colors shadow-sm w-full min-h-[48px] cursor-pointer"
        >
          Crear mi Espacio de Trabajo
        </button>

        {resolvedParams?.message && (
          <p className="mt-1 p-3 bg-rose-50 text-rose-600 text-center text-xs font-semibold rounded-xl border border-rose-100">
            {resolvedParams.message}
          </p>
        )}
      </form>
    </div>
  )
}
