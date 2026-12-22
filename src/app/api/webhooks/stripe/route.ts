import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import {
  getStripe,
  computeGraceDeadline,
  getPlanAmountMxn,
  type PlanKey,
  type BillingInterval,
  type SubscriptionStatus,
} from "@/lib/stripe";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function syncEmpresaMetadata(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  empresaId: string,
  patch: {
    plan?: PlanKey;
    estatus: SubscriptionStatus;
    monto?: number;
    vigencia_hasta?: string | null;
    gracia_hasta?: string | null;
    stripe_customer_id?: string | null;
  }
) {
  const { data: current } = await admin
    .from("empresas")
    .select("custom_metadata, plan_suscripcion")
    .eq("id", empresaId)
    .maybeSingle();

  const meta =
    current?.custom_metadata && typeof current.custom_metadata === "object"
      ? (current.custom_metadata as Record<string, unknown>)
      : {};
  const prevSub =
    meta.suscripcion && typeof meta.suscripcion === "object"
      ? (meta.suscripcion as Record<string, unknown>)
      : {};

  const nextSub = {
    ...prevSub,
    estatus: patch.estatus,
    monto: patch.monto ?? prevSub.monto ?? null,
    vigencia_hasta: patch.vigencia_hasta !== undefined ? patch.vigencia_hasta : prevSub.vigencia_hasta ?? null,
    gracia_hasta: patch.gracia_hasta !== undefined ? patch.gracia_hasta : prevSub.gracia_hasta ?? null,
    stripe_customer_id: patch.stripe_customer_id ?? prevSub.stripe_customer_id ?? null,
    actualizado_por: "stripe_webhook",
    actualizado_en: new Date().toISOString(),
  };

  await admin
    .from("empresas")
    .update({
      ...(patch.plan ? { plan_suscripcion: patch.plan } : {}),
      custom_metadata: {
        ...meta,
        suscripcion: nextSub,
      },
    })
    .eq("id", empresaId);
}

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!stripe || !webhookSecret) {
    return NextResponse.json(
      { code: "BILLING_NOT_CONFIGURED", error: "Stripe webhook no configurado." },
      { status: 503 }
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header." }, { status: 400 });
  }

  const rawBody = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    return NextResponse.json({ error: `Webhook signature verification failed: ${message}` }, { status: 400 });
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ error: "Service role client unavailable." }, { status: 500 });
  }

  // Idempotencia atomica: reclamar el evento antes de procesarlo para evitar race conditions
  const { error: claimError } = await admin.from("stripe_events").insert({
    id: event.id,
    type: event.type,
    empresa_id: null,
  });

  if (claimError) {
    if (claimError.code === "23505" || claimError.message?.toLowerCase().includes("duplicate")) {
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: "Failed to record webhook event." }, { status: 500 });
  }

  let empresaIdForLog: string | null = null;

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const empresaId = session.metadata?.empresa_id || null;
        const plan = (session.metadata?.plan || "PRO").toUpperCase() as PlanKey;
        const interval = (session.metadata?.interval === "year" ? "year" : "month") as BillingInterval;
        const customerId = typeof session.customer === "string" ? session.customer : null;
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : null;

        if (empresaId) {
          empresaIdForLog = empresaId;
          const monto = getPlanAmountMxn(plan, interval);

          await admin.from("tenant_subscriptions").upsert(
            {
              empresa_id: empresaId,
              stripe_customer_id: customerId,
              stripe_subscription_id: subscriptionId,
              plan,
              intervalo: interval,
              estatus: "ACTIVO",
              monto_mxn: monto,
              moneda: "mxn",
              gracia_hasta: null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "empresa_id" }
          );

          await syncEmpresaMetadata(admin, empresaId, {
            plan,
            estatus: "ACTIVO",
            monto,
            gracia_hasta: null,
            stripe_customer_id: customerId,
          });
        }
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : null;
        if (customerId) {
          const { data: subRow } = await admin
            .from("tenant_subscriptions")
            .select("empresa_id, plan, monto_mxn")
            .eq("stripe_customer_id", customerId)
            .maybeSingle();

          if (subRow?.empresa_id) {
            empresaIdForLog = subRow.empresa_id;
            const periodEnd = invoice.period_end
              ? new Date(invoice.period_end * 1000).toISOString()
              : null;

            await admin
              .from("tenant_subscriptions")
              .update({
                estatus: "ACTIVO",
                periodo_actual_fin: periodEnd,
                gracia_hasta: null,
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);

            await syncEmpresaMetadata(admin, subRow.empresa_id, {
              estatus: "ACTIVO",
              vigencia_hasta: periodEnd,
              gracia_hasta: null,
            });
          }
        }
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : null;
        if (customerId) {
          const { data: subRow } = await admin
            .from("tenant_subscriptions")
            .select("empresa_id")
            .eq("stripe_customer_id", customerId)
            .maybeSingle();

          if (subRow?.empresa_id) {
            empresaIdForLog = subRow.empresa_id;
            const graceUntil = computeGraceDeadline(new Date(), 7);

            await admin
              .from("tenant_subscriptions")
              .update({
                estatus: "GRACIA",
                gracia_hasta: graceUntil,
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);

            await syncEmpresaMetadata(admin, subRow.empresa_id, {
              estatus: "GRACIA",
              gracia_hasta: graceUntil,
            });
          }
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : null;
        if (customerId) {
          const { data: subRow } = await admin
            .from("tenant_subscriptions")
            .select("empresa_id")
            .eq("stripe_customer_id", customerId)
            .maybeSingle();

          if (subRow?.empresa_id) {
            empresaIdForLog = subRow.empresa_id;
            await admin
              .from("tenant_subscriptions")
              .update({
                estatus: "SOLO_LECTURA",
                cancel_at_period_end: false,
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);

            await syncEmpresaMetadata(admin, subRow.empresa_id, {
              estatus: "SOLO_LECTURA",
            });
          }
        }
        break;
      }

      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : null;
        if (customerId) {
          const { data: subRow } = await admin
            .from("tenant_subscriptions")
            .select("empresa_id")
            .eq("stripe_customer_id", customerId)
            .maybeSingle();

          if (subRow?.empresa_id) {
            empresaIdForLog = subRow.empresa_id;
            let mappedStatus: SubscriptionStatus = "ACTIVO";
            if (sub.status === "past_due" || sub.status === "unpaid") mappedStatus = "GRACIA";
            if (sub.status === "canceled") mappedStatus = "SOLO_LECTURA";
            if (sub.status === "trialing") mappedStatus = "TRIAL";

            const metaPlan = String(sub.metadata?.plan || "").toUpperCase();
            const syncedPlan: PlanKey | undefined =
              metaPlan === "STARTER" || metaPlan === "PRO" || metaPlan === "ENTERPRISE"
                ? metaPlan
                : undefined;

            const itemInterval = sub.items?.data?.[0]?.price?.recurring?.interval as string | undefined;
            const syncedInterval: BillingInterval | undefined =
              itemInterval === "year" ? "year" : itemInterval === "month" ? "month" : undefined;

            const unitAmount = sub.items?.data?.[0]?.price?.unit_amount;
            const syncedAmount = typeof unitAmount === "number" ? unitAmount / 100 : undefined;

            const itemPeriodEnd = sub.items?.data?.[0]?.current_period_end;
            const syncedPeriodEnd =
              typeof itemPeriodEnd === "number" ? new Date(itemPeriodEnd * 1000).toISOString() : undefined;

            await admin
              .from("tenant_subscriptions")
              .update({
                estatus: mappedStatus,
                cancel_at_period_end: Boolean(sub.cancel_at_period_end),
                ...(syncedPlan ? { plan: syncedPlan } : {}),
                ...(syncedInterval ? { intervalo: syncedInterval } : {}),
                ...(syncedAmount !== undefined ? { monto_mxn: syncedAmount } : {}),
                ...(syncedPeriodEnd ? { periodo_actual_fin: syncedPeriodEnd } : {}),
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);

            await syncEmpresaMetadata(admin, subRow.empresa_id, {
              ...(syncedPlan ? { plan: syncedPlan } : {}),
              estatus: mappedStatus,
              ...(syncedAmount !== undefined ? { monto: syncedAmount } : {}),
              ...(syncedPeriodEnd ? { vigencia_hasta: syncedPeriodEnd } : {}),
            });
          }
        }
        break;
      }

      default:
        break;
    }

    if (empresaIdForLog) {
      await admin
        .from("stripe_events")
        .update({ empresa_id: empresaIdForLog })
        .eq("id", event.id);
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    // Liberar el claim si fallo el procesamiento para permitir reintento de Stripe
    await admin.from("stripe_events").delete().eq("id", event.id);
    console.error("Stripe webhook processing error:", err);
    const message = err instanceof Error ? err.message : "Webhook processing error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
