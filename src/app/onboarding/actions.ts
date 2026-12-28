'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

const ALLOWED_PROFILES = new Set(['llantera_servicio_rapido', 'mecanica_general', 'hibrido'])
const ALLOWED_CAJA_MODES = new Set(['SIMPLE', 'DUAL'])

export async function createCompany(formData: FormData) {
  const supabase = await createClient()

  const empresaNombre = String(formData.get('empresa') || '').trim()
  const usuarioNombre = String(formData.get('nombre') || '').trim()
  const rawProfile = String(formData.get('business_profile') || 'llantera_servicio_rapido')
  const rawCajaMode = String(formData.get('caja_mode') || 'SIMPLE').toUpperCase()

  const businessProfile = ALLOWED_PROFILES.has(rawProfile) ? rawProfile : 'llantera_servicio_rapido'
  const cajaMode = ALLOWED_CAJA_MODES.has(rawCajaMode) ? rawCajaMode : 'SIMPLE'

  if (!empresaNombre || !usuarioNombre) {
    redirect('/onboarding?message=Faltan+datos')
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login?message=Inicia+sesi%C3%B3n+para+crear+tu+taller')
  }

  const { data: existingPerfil } = await supabase
    .from('perfiles')
    .select('empresa_id')
    .eq('id', user.id)
    .maybeSingle()

  if (existingPerfil?.empresa_id) {
    redirect('/tablero')
  }

  const { error } = await supabase.rpc('crear_empresa_y_perfil', {
    p_nombre_empresa: empresaNombre,
    p_nombre_usuario: usuarioNombre,
  })

  if (error) {
    console.error(error)
    redirect('/onboarding?message=Error+al+crear+la+empresa')
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('empresa_id')
    .eq('id', user.id)
    .maybeSingle()

  if (perfil?.empresa_id) {
    const { error: settingsError } = await supabase.from('tenant_settings').upsert(
      {
        empresa_id: perfil.empresa_id,
        business_profile: businessProfile,
        caja_mode: cajaMode,
        print_format: 'THERMAL_80MM',
        profeco_garantia_dias: 60,
        profeco_garantia_km: 3000,
        onboarding_completado: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'empresa_id' }
    )
    if (settingsError) {
      console.error('Error guardando tenant_settings en onboarding:', settingsError)
    }
  }

  revalidatePath('/', 'layout')
  redirect('/tablero')
}
