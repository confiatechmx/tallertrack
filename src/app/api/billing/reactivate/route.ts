import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { getStripe, isBillingAdminRole } from "@/lib/stripe";

export async function POST() {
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

    if (!perfil?.empresa_id || !isBillingAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede reactivar la suscripción." },
        { status: 403 }
      );
    }

    const stripe = getStripe();
    if (!stripe) {
      return NextResponse.json(
        { code: "BILLING_NOT_CONFIGURED", error: "Stripe no configurado." },
        { status: 503 }
      );
    }

    const { data: subRow } = await supabase
      .from("tenant_subscriptions")
      .select("stripe_subscription_id")
      .eq("empresa_id", perfil.empresa_id)
      .maybeSingle();

    if (!subRow?.stripe_subscription_id) {
      return NextResponse.json(
        { error: "No se encontró una suscripción para reactivar." },
        { status: 404 }
      );
    }

    await stripe.subscriptions.update(subRow.stripe_subscription_id, {
      cancel_at_period_end: false,
    });

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && serviceKey) {
      const admin = createAdminClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await admin
        .from("tenant_subscriptions")
        .update({
          cancel_at_period_end: false,
          updated_at: new Date().toISOString(),
        })
        .eq("empresa_id", perfil.empresa_id);
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("Stripe reactivate error:", err);
    const message = err instanceof Error ? err.message : "No se pudo reactivar la suscripción.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
