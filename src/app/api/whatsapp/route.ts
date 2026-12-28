import { NextResponse } from 'next/server';
import { getWhatsAppStatus, scanSixMonthReminders, logoutWhatsApp } from '@/lib/whatsapp';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { assertTenantWritableServer, isTenantAdminRole } from '@/lib/server/tenantGuard';

async function requireAuthenticatedTenant() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: 'No autenticado' }, { status: 401 }) };
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('empresa_id, rol')
    .eq('id', user.id)
    .maybeSingle();

  if (!perfil?.empresa_id) {
    return { error: NextResponse.json({ error: 'Perfil sin empresa asignada' }, { status: 403 }) };
  }

  return { supabase, user, perfil };
}

export async function GET() {
  try {
    const auth = await requireAuthenticatedTenant();
    if ('error' in auth) return auth.error;

    const statusData = await getWhatsAppStatus();
    return NextResponse.json(statusData);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error desconocido';
    console.error('Error in WhatsApp API route:', err);
    return NextResponse.json(
      { error: 'Fallo al obtener estado de WhatsApp', details: message },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedTenant();
    if ('error' in auth) return auth.error;

    const { supabase, perfil } = auth;
    if (!isTenantAdminRole(perfil.rol)) {
      return NextResponse.json({ error: 'Permisos insuficientes' }, { status: 403 });
    }

    const serviceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (serviceUrl && serviceKey) {
      const admin = createAdminClient(serviceUrl, serviceKey, { auth: { persistSession: false } });
      const writeCheck = await assertTenantWritableServer(admin, perfil.empresa_id);
      if (!writeCheck.ok) {
        return NextResponse.json({ error: writeCheck.error }, { status: writeCheck.status });
      }
    }

    const body = await request.json().catch(() => ({}));
    const { action, ruleId, active } = body as {
      action?: string;
      ruleId?: string;
      active?: boolean;
    };

    if (action === 'toggle_rule') {
      if (!ruleId || typeof active !== 'boolean') {
        return NextResponse.json({ error: 'ruleId y active requeridos' }, { status: 400 });
      }

      const { data, error } = await supabase
        .from('reglas_automatizacion')
        .update({ activa: active })
        .eq('id', ruleId)
        .eq('empresa_id', perfil.empresa_id)
        .select();

      if (error) {
        throw error;
      }

      if (!data || data.length === 0) {
        return NextResponse.json({ error: 'Regla no encontrada en tu taller' }, { status: 404 });
      }

      return NextResponse.json({ success: true, data });
    }

    if (action === 'force_cron') {
      const enqueuedCount = await scanSixMonthReminders(true);
      return NextResponse.json({ success: true, enqueuedCount });
    }

    if (action === 'logout') {
      const result = await logoutWhatsApp();
      if (result.success) {
        return NextResponse.json({ success: true });
      }
      return NextResponse.json({ error: result.error || 'Fallo al desvincular' }, { status: 500 });
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error desconocido';
    console.error('Error in WhatsApp API POST route:', err);
    return NextResponse.json(
      { error: 'Fallo al procesar petición', details: message },
      { status: 500 }
    );
  }
}
