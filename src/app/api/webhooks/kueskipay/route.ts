import { NextResponse } from 'next/server';

/**
 * Webhook de KueskiPay BNPL (deshabilitado / fail-closed hasta Etapa 4).
 * Evita aprobar pagos sin verificación real de firma HMAC.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: 'WEBHOOK_NOT_CONFIGURED',
      message: 'Integración de webhook KueskiPay BNPL programada para Etapa 4.',
    },
    { status: 501 }
  );
}
