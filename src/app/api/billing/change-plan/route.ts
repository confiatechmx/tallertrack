import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import {
  getStripe,
  getStripePriceId,
  getPlanAmountMxn,
  isBillingAdminRole,
  classifyPlanTransition,
  checkPlanUsageLimits,
  resolvePlanFromPrice,
  type PlanKey,
  type BillingInterval,
} from "@/lib/stripe";

const VALID_PLANS = new Set<PlanKey>(["STARTER", "PRO", "ENTERPRISE"]);
const VALID_INTERVALS = new Set<BillingInterval>(["month", "year"]);

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function releaseExistingSchedule(
  stripe: NonNullable<ReturnType<typeof getStripe>>,
  scheduleId: string | null | undefined
) {
  if (!scheduleId) return;
  try {
    const sched = await stripe.subscriptionSchedules.retrieve(scheduleId);
    if (sched.status === "not_started" || sched.status === "active") {
      await stripe.subscriptionSchedules.release(scheduleId);
    }
  } catch (err: unknown) {
    const stripeErr = err as { code?: string; statusCode?: number; message?: string };
    if (
      stripeErr?.code === "resource_missing" ||
      stripeErr?.statusCode === 404 ||
      /already.*(released|canceled|completed)/i.test(String(stripeErr?.message || ""))
    ) {
      return;
    }
    throw err;
  }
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
      mode?: string;
    };

    const targetPlan = String(body.plan || "").toUpperCase() as PlanKey;
    const targetInterval = (body.interval === "year" ? "year" : "month") as BillingInterval;
    const mode = body.mode === "confirm" ? "confirm" : "preview";

    if (!VALID_PLANS.has(targetPlan) || !VALID_INTERVALS.has(targetInterval)) {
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
        { error: "Solo el dueño o administrador puede cambiar el plan." },
        { status: 403 }
      );
    }

    const stripe = getStripe();
    if (!stripe) {
      return NextResponse.json(
        {
          code: "BILLING_NOT_CONFIGURED",
          error: "La pasarela de facturación aún no está configurada en este entorno.",
        },
        { status: 503 }
      );
    }

    const [{ data: subRow }, { data: perfilesRows }, { data: sucursalesRows }] = await Promise.all([
      supabase
        .from("tenant_subscriptions")
        .select("*")
        .eq("empresa_id", perfil.empresa_id)
        .maybeSingle(),
      supabase.from("perfiles").select("id, rol").eq("empresa_id", perfil.empresa_id),
      supabase.from("sucursales").select("id, activa").eq("empresa_id", perfil.empresa_id),
    ]);

    if (!subRow?.stripe_subscription_id || !subRow?.stripe_customer_id) {
      return NextResponse.json(
        {
          code: "NO_ACTIVE_SUBSCRIPTION",
          error: "Aún no cuentas con una suscripción activa en Stripe.",
        },
        { status: 409 }
      );
    }

    // Bloquear cambios si hay pago vencido / mora
    if (String(subRow.estatus || "").toUpperCase() === "GRACIA") {
      return NextResponse.json(
        {
          code: "INVOICE_PAST_DUE",
          error:
            "Tienes un pago pendiente. Actualiza tu tarjeta y liquida tu factura en el portal antes de cambiar de plan.",
        },
        { status: 409 }
      );
    }

    const liveSub = await stripe.subscriptions.retrieve(subRow.stripe_subscription_id);
    if (liveSub.status === "past_due" || liveSub.status === "unpaid") {
      return NextResponse.json(
        {
          code: "INVOICE_PAST_DUE",
          error:
            "Tienes un pago pendiente en Stripe. Liquida tu factura en 'Facturas y tarjeta' antes de cambiar de plan.",
        },
        { status: 409 }
      );
    }
    if (liveSub.status === "canceled") {
      return NextResponse.json(
        {
          code: "NO_ACTIVE_SUBSCRIPTION",
          error: "Tu suscripción anterior ya fue cancelada. Puedes iniciar un nuevo plan.",
        },
        { status: 409 }
      );
    }

    const currentItem = liveSub.items.data[0];
    if (!currentItem) {
      return NextResponse.json({ error: "Suscripción sin item activo en Stripe." }, { status: 500 });
    }

    const resolvedCurrent = resolvePlanFromPrice({
      priceId: currentItem.price?.id,
      unitAmount: currentItem.price?.unit_amount,
      interval: currentItem.price?.recurring?.interval as string | undefined,
      metadataPlan: liveSub.metadata?.plan || subRow.plan,
    });

    const currentPlan: PlanKey =
      resolvedCurrent.plan || (String(subRow.plan || "STARTER").toUpperCase() as PlanKey);
    const currentInterval: BillingInterval =
      resolvedCurrent.interval || (subRow.intervalo === "year" ? "year" : "month");

    // Validar límites reales antes de bajar/cambiar de plan
    const activeUsers = (perfilesRows || []).filter(
      (p) => String(p.rol || "").toUpperCase() !== "SUPERADMIN"
    ).length;
    const activeBranches = (sucursalesRows || []).filter((s) => s.activa !== false).length;
    const limitCheck = checkPlanUsageLimits(targetPlan, activeUsers, activeBranches);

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

    const transition = classifyPlanTransition(
      currentPlan,
      currentInterval,
      targetPlan,
      targetInterval
    );

    if (transition === "NOOP") {
      return NextResponse.json({
        transition: "NOOP",
        message: "Ya te encuentras en este plan e intervalo.",
      });
    }

    const targetPriceId = getStripePriceId(targetPlan, targetInterval);
    if (!targetPriceId) {
      return NextResponse.json(
        {
          code: "PRICE_NOT_CONFIGURED",
          error: "El precio de Stripe para este plan no está configurado en el servidor.",
        },
        { status: 503 }
      );
    }

    const periodEndUnix = currentItem.current_period_end;
    const periodEndIso = periodEndUnix
      ? new Date(periodEndUnix * 1000).toISOString()
      : subRow.periodo_actual_fin;
    const shouldResetAnchor = currentInterval === "month" && targetInterval === "year";

    // -------------------------
    // MODO PREVIEW
    // -------------------------
    if (mode === "preview") {
      if (transition === "SCHEDULE_PERIOD_END") {
        return NextResponse.json({
          transition,
          currentPlan,
          currentInterval,
          targetPlan,
          targetInterval,
          effectiveAt: periodEndIso,
          targetAmountMxn: getPlanAmountMxn(targetPlan, targetInterval),
          amountDueTodayMxn: 0,
          creditAppliedMxn: 0,
        });
      }

      // IMMEDIATE_PRORATE: pedir cálculo exacto a Stripe
      const preview = await stripe.invoices.createPreview({
        customer: subRow.stripe_customer_id,
        subscription: liveSub.id,
        subscription_details: {
          items: [{ id: currentItem.id, price: targetPriceId }],
          proration_behavior: "always_invoice",
          ...(shouldResetAnchor ? { billing_cycle_anchor: { type: "now" as const } } : {}),
        },
      });

      const amountDueTodayMxn = Math.max(0, (preview.amount_due ?? 0) / 100);
      const prorationCreditCentavos = (preview.lines?.data || [])
        .filter((line) => (line.amount ?? 0) < 0)
        .reduce((sum, line) => sum + Math.abs(line.amount ?? 0), 0);
      const creditAppliedMxn = prorationCreditCentavos / 100;

      return NextResponse.json({
        transition,
        currentPlan,
        currentInterval,
        targetPlan,
        targetInterval,
        effectiveAt: new Date().toISOString(),
        nextRenewalAt: shouldResetAnchor
          ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
          : periodEndIso,
        targetAmountMxn: getPlanAmountMxn(targetPlan, targetInterval),
        amountDueTodayMxn,
        creditAppliedMxn,
      });
    }

    // -------------------------
    // MODO CONFIRM
    // -------------------------
    const admin = getAdminSupabase();

    if (transition === "IMMEDIATE_PRORATE") {
      // Liberar cualquier schedule pendiente previo antes de actualizar
      const existingScheduleId =
        subRow.stripe_schedule_id ||
        (typeof liveSub.schedule === "string" ? liveSub.schedule : liveSub.schedule?.id || null);
      await releaseExistingSchedule(stripe, existingScheduleId);

      const updatedSub = await stripe.subscriptions.update(liveSub.id, {
        items: [{ id: currentItem.id, price: targetPriceId }],
        proration_behavior: "always_invoice",
        payment_behavior: "error_if_incomplete",
        cancel_at_period_end: false,
        ...(shouldResetAnchor ? { billing_cycle_anchor: { type: "now" as const } } : {}),
        metadata: {
          ...liveSub.metadata,
          empresa_id: perfil.empresa_id,
          plan: targetPlan,
          interval: targetInterval,
        },
      });

      const updatedItem = updatedSub.items.data[0];
      const newPeriodEndIso = updatedItem?.current_period_end
        ? new Date(updatedItem.current_period_end * 1000).toISOString()
        : null;
      const newAmountMxn = getPlanAmountMxn(targetPlan, targetInterval);

      if (admin) {
        await admin
          .from("tenant_subscriptions")
          .update({
            plan: targetPlan,
            intervalo: targetInterval,
            estatus: "ACTIVO",
            monto_mxn: newAmountMxn,
            periodo_actual_fin: newPeriodEndIso,
            cancel_at_period_end: false,
            stripe_schedule_id: null,
            pending_plan: null,
            pending_intervalo: null,
            pending_effective_at: null,
            gracia_hasta: null,
            updated_at: new Date().toISOString(),
          })
          .eq("empresa_id", perfil.empresa_id);

        const { data: currentEmpresa } = await admin
          .from("empresas")
          .select("custom_metadata")
          .eq("id", perfil.empresa_id)
          .maybeSingle();

        const meta =
          currentEmpresa?.custom_metadata && typeof currentEmpresa.custom_metadata === "object"
            ? (currentEmpresa.custom_metadata as Record<string, unknown>)
            : {};
        const prevSubMeta =
          meta.suscripcion && typeof meta.suscripcion === "object"
            ? (meta.suscripcion as Record<string, unknown>)
            : {};

        await admin
          .from("empresas")
          .update({
            plan_suscripcion: targetPlan,
            custom_metadata: {
              ...meta,
              suscripcion: {
                ...prevSubMeta,
                estatus: "ACTIVO",
                monto: newAmountMxn,
                vigencia_hasta: newPeriodEndIso,
                gracia_hasta: null,
                actualizado_por: "change_plan_api",
                actualizado_en: new Date().toISOString(),
              },
            },
          })
          .eq("id", perfil.empresa_id);
      }

      return NextResponse.json({
        ok: true,
        transition,
        plan: targetPlan,
        interval: targetInterval,
        effectiveAt: new Date().toISOString(),
        periodoActualFin: newPeriodEndIso,
      });
    }

    // SCHEDULE_PERIOD_END (downgrade o anual → mensual)
    const existingScheduleId =
      subRow.stripe_schedule_id ||
      (typeof liveSub.schedule === "string" ? liveSub.schedule : liveSub.schedule?.id || null);

    let scheduleId: string;
    if (existingScheduleId) {
      try {
        const currentSchedule = await stripe.subscriptionSchedules.retrieve(existingScheduleId);
        if (currentSchedule.status === "active" || currentSchedule.status === "not_started") {
          const updatedSched = await stripe.subscriptionSchedules.update(existingScheduleId, {
            end_behavior: "release",
            phases: [
              {
                start_date: currentSchedule.phases[0]?.start_date || currentItem.current_period_start,
                end_date: periodEndUnix,
                items: [{ price: currentItem.price.id, quantity: 1 }],
              },
              {
                start_date: periodEndUnix,
                items: [{ price: targetPriceId, quantity: 1 }],
                metadata: {
                  empresa_id: perfil.empresa_id,
                  plan: targetPlan,
                  interval: targetInterval,
                },
              },
            ],
            metadata: {
              empresa_id: perfil.empresa_id,
              pending_plan: targetPlan,
              pending_interval: targetInterval,
            },
          });
          scheduleId = updatedSched.id;
        } else {
          const created = await stripe.subscriptionSchedules.create({
            from_subscription: liveSub.id,
          });
          const updatedSched = await stripe.subscriptionSchedules.update(created.id, {
            end_behavior: "release",
            phases: [
              {
                start_date: currentItem.current_period_start,
                end_date: periodEndUnix,
                items: [{ price: currentItem.price.id, quantity: 1 }],
              },
              {
                start_date: periodEndUnix,
                items: [{ price: targetPriceId, quantity: 1 }],
                metadata: {
                  empresa_id: perfil.empresa_id,
                  plan: targetPlan,
                  interval: targetInterval,
                },
              },
            ],
            metadata: {
              empresa_id: perfil.empresa_id,
              pending_plan: targetPlan,
              pending_interval: targetInterval,
            },
          });
          scheduleId = updatedSched.id;
        }
      } catch {
        const created = await stripe.subscriptionSchedules.create({
          from_subscription: liveSub.id,
        });
        const updatedSched = await stripe.subscriptionSchedules.update(created.id, {
          end_behavior: "release",
          phases: [
            {
              start_date: currentItem.current_period_start,
              end_date: periodEndUnix,
              items: [{ price: currentItem.price.id, quantity: 1 }],
            },
            {
              start_date: periodEndUnix,
              items: [{ price: targetPriceId, quantity: 1 }],
              metadata: {
                empresa_id: perfil.empresa_id,
                plan: targetPlan,
                interval: targetInterval,
              },
            },
          ],
          metadata: {
            empresa_id: perfil.empresa_id,
            pending_plan: targetPlan,
            pending_interval: targetInterval,
          },
        });
        scheduleId = updatedSched.id;
      }
    } else {
      const created = await stripe.subscriptionSchedules.create({
        from_subscription: liveSub.id,
      });
      const updatedSched = await stripe.subscriptionSchedules.update(created.id, {
        end_behavior: "release",
        phases: [
          {
            start_date: currentItem.current_period_start,
            end_date: periodEndUnix,
            items: [{ price: currentItem.price.id, quantity: 1 }],
          },
          {
            start_date: periodEndUnix,
            items: [{ price: targetPriceId, quantity: 1 }],
            metadata: {
              empresa_id: perfil.empresa_id,
              plan: targetPlan,
              interval: targetInterval,
            },
          },
        ],
        metadata: {
          empresa_id: perfil.empresa_id,
          pending_plan: targetPlan,
          pending_interval: targetInterval,
        },
      });
      scheduleId = updatedSched.id;
    }

    if (admin) {
      await admin
        .from("tenant_subscriptions")
        .update({
          stripe_schedule_id: scheduleId,
          pending_plan: targetPlan,
          pending_intervalo: targetInterval,
          pending_effective_at: periodEndIso,
          updated_at: new Date().toISOString(),
        })
        .eq("empresa_id", perfil.empresa_id);
    }

    return NextResponse.json({
      ok: true,
      transition,
      pendingPlan: targetPlan,
      pendingInterval: targetInterval,
      pendingEffectiveAt: periodEndIso,
      scheduleId,
    });
  } catch (err: unknown) {
    console.error("Stripe change-plan error:", err);
    const message =
      err instanceof Error ? err.message : "No se pudo procesar el cambio de plan.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE() {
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
        { error: "No autorizado para cancelar el cambio programado." },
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
      .select("stripe_schedule_id")
      .eq("empresa_id", perfil.empresa_id)
      .maybeSingle();

    if (subRow?.stripe_schedule_id) {
      await releaseExistingSchedule(stripe, subRow.stripe_schedule_id);
    }

    const admin = getAdminSupabase();
    if (admin) {
      await admin
        .from("tenant_subscriptions")
        .update({
          stripe_schedule_id: null,
          pending_plan: null,
          pending_intervalo: null,
          pending_effective_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("empresa_id", perfil.empresa_id);
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("Stripe release schedule error:", err);
    const message =
      err instanceof Error ? err.message : "No se pudo cancelar el cambio programado.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
