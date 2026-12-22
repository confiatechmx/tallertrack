import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getStripe,
  getStripePriceId,
  getPlanAmountMxn,
  TALLERTRACK_PLANS,
  isBillingAdminRole,
  checkPlanUsageLimits,
  resolveSafeBillingOrigin,
  type PlanKey,
  type BillingInterval,
} from "@/lib/stripe";

const VALID_PLANS = new Set<PlanKey>(["STARTER", "PRO", "ENTERPRISE"]);
const VALID_INTERVALS = new Set<BillingInterval>(["month", "year"]);
const ACTIVE_SUB_STATUSES = new Set(["active", "trialing", "past_due", "unpaid"]);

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

    if (!isBillingAdminRole(perfil.rol)) {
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

    const [{ data: empresa }, { data: existingSub }, { data: perfilesRows }, { data: sucursalesRows }] =
      await Promise.all([
        supabase
          .from("empresas")
          .select("id, nombre_comercial, email_contacto")
          .eq("id", perfil.empresa_id)
          .maybeSingle(),
        supabase
          .from("tenant_subscriptions")
          .select("stripe_customer_id, stripe_subscription_id, estatus")
          .eq("empresa_id", perfil.empresa_id)
          .maybeSingle(),
        supabase
          .from("perfiles")
          .select("id, rol")
          .eq("empresa_id", perfil.empresa_id),
        supabase
          .from("sucursales")
          .select("id, activa")
          .eq("empresa_id", perfil.empresa_id),
      ]);

    // Guard anti-doble suscripción en BD
    if (
      existingSub?.stripe_subscription_id &&
      ["ACTIVO", "GRACIA"].includes(String(existingSub.estatus || "").toUpperCase())
    ) {
      return NextResponse.json(
        {
          code: "ALREADY_SUBSCRIBED",
          error:
            "Ya cuentas con una suscripción activa. Usa el cambio de plan para evitar un doble cobro.",
        },
        { status: 409 }
      );
    }

    // Guard anti-doble suscripción directamente en Stripe (si ya tiene customer_id)
    if (existingSub?.stripe_customer_id) {
      const liveSubs = await stripe.subscriptions.list({
        customer: existingSub.stripe_customer_id,
        status: "all",
        limit: 10,
      });
      const hasLiveSub = liveSubs.data.some((s) => ACTIVE_SUB_STATUSES.has(s.status));
      if (hasLiveSub) {
        return NextResponse.json(
          {
            code: "ALREADY_SUBSCRIBED",
            error:
              "Detectamos una suscripción vigente en Stripe. Usa el cambio de plan o administra tu suscripción actual.",
          },
          { status: 409 }
        );
      }
    }

    // Validar límites de usuarios y sucursales antes de reactivar/contratar
    const activeUsers = (perfilesRows || []).filter(
      (p) => String(p.rol || "").toUpperCase() !== "SUPERADMIN"
    ).length;
    const activeBranches = (sucursalesRows || []).filter((s) => s.activa !== false).length;
    const limitCheck = checkPlanUsageLimits(plan, activeUsers, activeBranches);

    if (!limitCheck.ok) {
      return NextResponse.json(
        {
          code: "LIMIT_EXCEEDED",
          error: limitCheck.reasons.join(" "),
          reasons: limitCheck.reasons,
          activeUsers,
          activeBranches,
        },
        { status: 409 }
      );
    }

    const origin = resolveSafeBillingOrigin(req.headers.get("origin"));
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
                description: planDef.subtitulo,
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
      success_url: `${origin}/configuracion?tab=Suscripcion&billing=success`,
      cancel_url: `${origin}/configuracion?tab=Suscripcion&billing=cancelled`,
    });

    return NextResponse.json({ url: session.url, sessionId: session.id });
  } catch (err: unknown) {
    console.error("Stripe checkout error:", err);
    const message = err instanceof Error ? err.message : "No se pudo iniciar el checkout.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
