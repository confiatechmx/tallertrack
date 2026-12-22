import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { createClient } from '@/lib/supabase/server';

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) return false;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expected =
    'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');

  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function GET(request: Request) {
  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (!verifyToken) {
    return new NextResponse('Webhook verify token not configured', { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode && token) {
    if (mode === 'subscribe' && token === verifyToken) {
      return new NextResponse(challenge, { status: 200 });
    }
    return new NextResponse('Forbidden', { status: 403 });
  }

  return new NextResponse('Bad Request', { status: 400 });
}

export async function POST(request: Request) {
  try {
    if (!process.env.META_APP_SECRET) {
      return new NextResponse('Meta webhook secret not configured', { status: 503 });
    }

    const rawBody = await request.text();
    const signature = request.headers.get('x-hub-signature-256');
    if (!verifyMetaSignature(rawBody, signature)) {
      return new NextResponse('Invalid signature', { status: 401 });
    }

    const body = JSON.parse(rawBody);
    const supabase = await createClient();

    if (body.object) {
      const change = body.entry?.[0]?.changes?.[0]?.value;
      const message = change?.messages?.[0];
      if (message) {
        const phoneNumberId = change?.metadata?.phone_number_id as string | undefined;
        if (!phoneNumberId) {
          console.warn('[Meta Webhook] Evento sin metadata.phone_number_id; ignorado por seguridad multi-tenant');
          return new NextResponse('EVENT_RECEIVED', { status: 200 });
        }

        // Resolver tenant por phone_number_id cuando la integración WABA multi-tenant esté activa (Etapa 3A)
        const { data: empresa } = await supabase
          .from('empresas')
          .select('id')
          .filter('custom_metadata->whatsapp->>phone_number_id', 'eq', phoneNumberId)
          .maybeSingle();

        if (!empresa?.id) {
          console.warn('[Meta Webhook] phone_number_id no mapeado a ninguna empresa:', phoneNumberId);
          return new NextResponse('EVENT_RECEIVED', { status: 200 });
        }

        const senderId = String(message.from || '');
        const textContent = message.text?.body || '[Multimedia/Otro]';
        const canal = 'WhatsApp_Cloud';

        let { data: conversacion } = await supabase
          .from('conversaciones_omnicanal')
          .select('id')
          .eq('empresa_id', empresa.id)
          .eq('canal', canal)
          .eq('identificador_externo', senderId)
          .maybeSingle();

        if (!conversacion) {
          const { data: newConv } = await supabase
            .from('conversaciones_omnicanal')
            .insert({
              empresa_id: empresa.id,
              canal,
              identificador_externo: senderId,
              estado: 'Abierto',
            })
            .select('id')
            .single();
          conversacion = newConv;
        }

        if (conversacion) {
          await supabase.from('mensajes_omnicanal').insert({
            empresa_id: empresa.id,
            conversacion_id: conversacion.id,
            sentido: 'Entrante',
            tipo: 'Texto',
            contenido: textContent,
            metadatos: { raw_payload: message },
          });

          await supabase
            .from('conversaciones_omnicanal')
            .update({ ultimo_mensaje_at: new Date().toISOString(), estado: 'Abierto' })
            .eq('id', conversacion.id)
            .eq('empresa_id', empresa.id);
        }
      }
      return new NextResponse('EVENT_RECEIVED', { status: 200 });
    }

    return new NextResponse('Not Found', { status: 404 });
  } catch (error) {
    console.error('Error procesando Meta Webhook:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
