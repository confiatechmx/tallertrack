import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getStripe,
  getStripePriceId,
  getPlanAmountMxn,
  TALLERTRACK_PLANS,
  type PlanKey,
  type BillingInterval,
} from "@/lib/stripe";

const VALID_PLANS = new Set<PlanKey>(["STARTER", "PRO", "ENTERPRISE"]);
const VALID_INTERVALS = new Set<BillingInterval>(["month", "year"]);

const TRUSTED_RETURN_ORIGIN = process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://www.tallertrack.com";

function resolveSafeOrigin(req: NextRequest): string {
  const origin = req.headers.get("origin");
  if (!origin) return TRUSTED_RETURN_ORIGIN;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "tallertrack.com" ||
      host.endsWith(".tallertrack.com") ||
      host.endsWith(".vercel.app")
    ) {
      return parsed.origin;
    }
  } catch {
    // fallback below
  }
  return TRUSTED_RETURN_ORIGIN;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      plan?: string;
      interval?: string;
    };

    const plan = String(body.plan || "PRO").toUpperCase() as PlanKey;
    const interval = (body.interval === "year" ? "year" : "month") as BillingInterval;

    if (!VALID_PLANS.has(plan) || !VALID_INTERVALS.has(interval)) {
      return NextResponse.json({ error: "Plan o intervalo inválido." }, { status: 400 });
    }

    const { data: perfil } = await supabase
      .from("perfiles")
      .select("empresa_id, rol")
      .eq("id", user.id)
      .maybeSingle();

    if (!perfil?.empresa_id) {
      return NextResponse.json({ error: "Perfil sin empresa asignada." }, { status: 403 });
    }

    const rolUpper = String(perfil.rol || "").toUpperCase();
    const isAllowed =
      rolUpper === "ADMIN" ||
      rolUpper === "ADMINISTRADOR" ||
      rolUpper === "DUENO" ||
      rolUpper === "DUEÑO" ||
      rolUpper === "OWNER" ||
      rolUpper === "SUPERADMIN";

    if (!isAllowed) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede gestionar la suscripción." },
        { status: 403 }
      );
    }

    const stripe = getStripe();
    if (!stripe) {
      return NextResponse.json(
        {
          code: "BILLING_NOT_CONFIGURED",
          error:
            "La pasarela de facturación aún no está configurada en este entorno. Contacta a soporte para activar tu plan.",
        },
        { status: 503 }
      );
    }

    const { data: empresa } = await supabase
      .from("empresas")
      .select("id, nombre_comercial, email_contacto")
      .eq("id", perfil.empresa_id)
      .maybeSingle();

    const { data: existingSub } = await supabase
      .from("tenant_subscriptions")
      .select("stripe_customer_id")
      .eq("empresa_id", perfil.empresa_id)
      .maybeSingle();

    const origin = resolveSafeOrigin(req);
    const configuredPriceId = getStripePriceId(plan, interval);
    const planDef = TALLERTRACK_PLANS[plan];
    const amountCentavos = getPlanAmountMxn(plan, interval) * 100;

    const lineItems = configuredPriceId
      ? [{ price: configuredPriceId, quantity: 1 }]
      : [
          {
            price_data: {
              currency: "mxn",
              product_data: {
                name: `TallerTrack ${planDef.nombre} (${interval === "year" ? "Anual" : "Mensual"})`,
                description:
                  interval === "year"
                    ? `${planDef.subtitulo} · Setup Fee bonificado 100%`
                    : planDef.subtitulo,
              },
              unit_amount: amountCentavos,
              recurring: { interval },
            },
            quantity: 1,
          },
        ];

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      locale: "es-419",
      customer: existingSub?.stripe_customer_id || undefined,
      customer_email: existingSub?.stripe_customer_id
        ? undefined
        : empresa?.email_contacto || user.email || undefined,
      line_items: lineItems,
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      tax_id_collection: { enabled: true },
      metadata: {
        empresa_id: perfil.empresa_id,
        plan,
        interval,
      },
      subscription_data: {
        metadata: {
          empresa_id: perfil.empresa_id,
          plan,
          interval,
        },
      },
      success_url: `${origin}/configuracion?tab=Empresa&billing=success`,
      cancel_url: `${origin}/configuracion?tab=Empresa&billing=cancelled`,
    });

    return NextResponse.json({ url: session.url, sessionId: session.id });
  } catch (err: unknown) {
    console.error("Stripe checkout error:", err);
    const message = err instanceof Error ? err.message : "No se pudo iniciar el checkout.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
