import { NextResponse } from 'next/server';

/**
 * Webhook de Mercado Pago (deshabilitado / fail-closed hasta Etapa 3A/4).
 * Evita aprobar pagos sin verificación real de firma HMAC y consulta a API de MP.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: 'WEBHOOK_NOT_CONFIGURED',
      message: 'Integración de webhook Mercado Pago programada para Etapa 3A/4.',
    },
    { status: 501 }
  );
}
