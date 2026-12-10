/**
 * Servicio WhatsApp (Serverless-safe).
 * @whiskeysockets/baileys fue retirado en Etapa 2 por incompatibilidad con runtimes serverless (Vercel).
 * En Etapa 3A se conectará aquí la integración oficial Meta WABA / Cloud API desde /configuracion/integraciones.
 */

export async function getWhatsAppStatus(): Promise<{
  status: 'Connected' | 'Disconnected' | 'Connecting';
  qr: string | null;
  provider: 'META_WABA_PENDING';
  message: string;
}> {
  return {
    status: 'Disconnected',
    qr: null,
    provider: 'META_WABA_PENDING',
    message: 'Motor Baileys retirado. Disponible vía Meta WhatsApp Business API en Etapa 3A.',
  };
}

export async function scanSixMonthReminders(_force = false): Promise<number> {
  return 0;
}

export async function logoutWhatsApp(): Promise<{ success: boolean; error?: string }> {
  return { success: true };
}
