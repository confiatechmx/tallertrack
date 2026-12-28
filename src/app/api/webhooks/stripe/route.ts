import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import {
  getStripe,
  computeGraceDeadline,
  getPlanAmountMxn,
  resolvePlanFromPrice,
  type PlanKey,
  type BillingInterval,
  type SubscriptionStatus,
} from "@/lib/stripe";
import { emitTallerTrackPulse, type TallerPulseSeverity } from "@/lib/pulse";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function logBillingAlert(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  empresaId: string | null,
  tipoEvento: string,
  severidad: TallerPulseSeverity,
  payload: Record<string, unknown>
) {
  try {
    const n1dRes = await emitTallerTrackPulse(tipoEvento, severidad, {
      empresa_id: empresaId,
      ...payload,
    });
    await admin.from("hq_telemetry_events").insert({
      empresa_id: empresaId,
      tipo_evento: tipoEvento,
      nivel_severidad: severidad,
      origen: "STRIPE_WEBHOOK",
      payload,
      n1d_dispatched: Boolean(n1dRes.ok),
    });
  } catch {
    // Nunca romper la respuesta 200 al webhook por fallo de telemetria
  }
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
    vigencia_hasta:
      patch.vigencia_hasta !== undefined ? patch.vigencia_hasta : prevSub.vigencia_hasta ?? null,
    gracia_hasta:
      patch.gracia_hasta !== undefined ? patch.gracia_hasta : prevSub.gracia_hasta ?? null,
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
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${message}` },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ error: "Service role client unavailable." }, { status: 500 });
  }

  // Idempotencia atómica: reclamar el evento antes de procesarlo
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
              cancel_at_period_end: false,
              stripe_schedule_id: null,
              pending_plan: null,
              pending_intervalo: null,
              pending_effective_at: null,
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
            // Elegir la línea positiva de suscripción (evitar líneas negativas de crédito por prorrateo)
            const lines = invoice.lines?.data || [];
            const positiveLine =
              lines.find((l) => (l.amount ?? 0) > 0 && l.period?.end) ||
              lines[lines.length - 1];
            const periodEndSec = positiveLine?.period?.end || invoice.period_end;
            const periodEnd = periodEndSec
              ? new Date(periodEndSec * 1000).toISOString()
              : null;

            const linePricing = positiveLine?.pricing?.price_details?.price;
            const priceId = typeof linePricing === "string" ? linePricing : null;
            const unitAmt =
              typeof positiveLine?.pricing?.unit_amount_decimal === "string"
                ? Math.round(Number(positiveLine.pricing.unit_amount_decimal))
                : undefined;
            const resolved = resolvePlanFromPrice({
              priceId,
              unitAmount: unitAmt ?? undefined,
            });

            const { error: subUpdErr } = await admin
              .from("tenant_subscriptions")
              .update({
                estatus: "ACTIVO",
                ...(periodEnd ? { periodo_actual_fin: periodEnd } : {}),
                ...(resolved.plan ? { plan: resolved.plan } : {}),
                ...(resolved.interval ? { intervalo: resolved.interval } : {}),
                ...(resolved.plan && resolved.interval
                  ? { monto_mxn: getPlanAmountMxn(resolved.plan, resolved.interval) }
                  : {}),
                gracia_hasta: null,
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);
            if (subUpdErr) throw subUpdErr;

            await syncEmpresaMetadata(admin, subRow.empresa_id, {
              ...(resolved.plan ? { plan: resolved.plan } : {}),
              estatus: "ACTIVO",
              ...(periodEnd ? { vigencia_hasta: periodEnd } : {}),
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

            await logBillingAlert(admin, subRow.empresa_id, "BILLING_PAYMENT_FAILED", "WARNING", {
              invoice_id: invoice.id,
              amount_due_mxn: (invoice.amount_due ?? 0) / 100,
              grace_until: graceUntil,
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
                stripe_schedule_id: null,
                pending_plan: null,
                pending_intervalo: null,
                pending_effective_at: null,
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
            let mappedStatus: SubscriptionStatus = "SOLO_LECTURA";
            if (sub.status === "active") mappedStatus = "ACTIVO";
            else if (sub.status === "trialing") mappedStatus = "TRIAL";
            else if (sub.status === "past_due" || sub.status === "unpaid" || sub.status === "incomplete") {
              mappedStatus = "GRACIA";
            } else {
              // canceled | incomplete_expired | paused
              mappedStatus = "SOLO_LECTURA";
            }

            const item = sub.items?.data?.[0];
            const resolved = resolvePlanFromPrice({
              priceId: item?.price?.id,
              unitAmount: item?.price?.unit_amount,
              interval: item?.price?.recurring?.interval as string | undefined,
              metadataPlan: sub.metadata?.plan,
            });

            const syncedAmount =
              typeof item?.price?.unit_amount === "number"
                ? item.price.unit_amount / 100
                : resolved.plan && resolved.interval
                ? getPlanAmountMxn(resolved.plan, resolved.interval)
                : undefined;

            const itemPeriodEnd = item?.current_period_end;
            const syncedPeriodEnd =
              typeof itemPeriodEnd === "number" ? new Date(itemPeriodEnd * 1000).toISOString() : undefined;

            await admin
              .from("tenant_subscriptions")
              .update({
                estatus: mappedStatus,
                cancel_at_period_end: Boolean(sub.cancel_at_period_end),
                ...(resolved.plan ? { plan: resolved.plan } : {}),
                ...(resolved.interval ? { intervalo: resolved.interval } : {}),
                ...(syncedAmount !== undefined ? { monto_mxn: syncedAmount } : {}),
                ...(syncedPeriodEnd ? { periodo_actual_fin: syncedPeriodEnd } : {}),
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);

            await syncEmpresaMetadata(admin, subRow.empresa_id, {
              ...(resolved.plan ? { plan: resolved.plan } : {}),
              estatus: mappedStatus,
              ...(syncedAmount !== undefined ? { monto: syncedAmount } : {}),
              ...(syncedPeriodEnd ? { vigencia_hasta: syncedPeriodEnd } : {}),
            });
          }
        }
        break;
      }

      case "subscription_schedule.updated": {
        const schedule = event.data.object as Stripe.SubscriptionSchedule;
        const customerId = typeof schedule.customer === "string" ? schedule.customer : null;
        if (customerId) {
          const { data: subRow } = await admin
            .from("tenant_subscriptions")
            .select("empresa_id")
            .eq("stripe_customer_id", customerId)
            .maybeSingle();

          if (subRow?.empresa_id) {
            empresaIdForLog = subRow.empresa_id;
            const futurePhase = schedule.phases?.[1];
            const futurePriceId =
              typeof futurePhase?.items?.[0]?.price === "string"
                ? futurePhase.items[0].price
                : null;
            const resolved = resolvePlanFromPrice({
              priceId: futurePriceId,
              metadataPlan: futurePhase?.metadata?.plan || schedule.metadata?.pending_plan,
            });
            const effectiveAt = futurePhase?.start_date
              ? new Date(futurePhase.start_date * 1000).toISOString()
              : null;

            await admin
              .from("tenant_subscriptions")
              .update({
                stripe_schedule_id: schedule.id,
                pending_plan: resolved.plan || null,
                pending_intervalo: resolved.interval || null,
                pending_effective_at: effectiveAt,
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);
          }
        }
        break;
      }

      case "subscription_schedule.released":
      case "subscription_schedule.canceled": {
        const schedule = event.data.object as Stripe.SubscriptionSchedule;
        const customerId = typeof schedule.customer === "string" ? schedule.customer : null;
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
                stripe_schedule_id: null,
                pending_plan: null,
                pending_intervalo: null,
                pending_effective_at: null,
                updated_at: new Date().toISOString(),
              })
              .eq("empresa_id", subRow.empresa_id);
          }
        }
        break;
      }

      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        await logBillingAlert(admin, null, "BILLING_DISPUTE_CREATED", "CRITICAL", {
          dispute_id: dispute.id,
          charge_id: typeof dispute.charge === "string" ? dispute.charge : null,
          amount_mxn: (dispute.amount ?? 0) / 100,
          reason: dispute.reason,
          status: dispute.status,
        });
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const customerId = typeof charge.customer === "string" ? charge.customer : null;
        let empId: string | null = null;
        if (customerId) {
          const { data: subRow } = await admin
            .from("tenant_subscriptions")
            .select("empresa_id")
            .eq("stripe_customer_id", customerId)
            .maybeSingle();
          empId = subRow?.empresa_id || null;
          empresaIdForLog = empId;
        }
        await logBillingAlert(admin, empId, "BILLING_CHARGE_REFUNDED", "WARNING", {
          charge_id: charge.id,
          amount_refunded_mxn: (charge.amount_refunded ?? 0) / 100,
          currency: charge.currency,
        });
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
    await admin.from("stripe_events").delete().eq("id", event.id);
    console.error("Stripe webhook processing error:", err);
    const message = err instanceof Error ? err.message : "Webhook processing error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
