import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";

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

    const { data: perfil } = await supabase
      .from("perfiles")
      .select("empresa_id, rol")
      .eq("id", user.id)
      .maybeSingle();

    if (!perfil?.empresa_id) {
      return NextResponse.json({ error: "Perfil sin empresa asignada." }, { status: 403 });
    }

    const stripe = getStripe();
    if (!stripe) {
      return NextResponse.json(
        {
          code: "BILLING_NOT_CONFIGURED",
          error: "El portal de facturación aún no está configurado en este entorno.",
        },
        { status: 503 }
      );
    }

    const { data: sub } = await supabase
      .from("tenant_subscriptions")
      .select("stripe_customer_id")
      .eq("empresa_id", perfil.empresa_id)
      .maybeSingle();

    if (!sub?.stripe_customer_id) {
      return NextResponse.json(
        { error: "Esta empresa aún no tiene un cliente activo en Stripe." },
        { status: 404 }
      );
    }

    const origin = req.headers.get("origin") || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${origin}/configuracion?tab=Empresa`,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (err: unknown) {
    console.error("Stripe portal error:", err);
    const message = err instanceof Error ? err.message : "No se pudo abrir el portal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
