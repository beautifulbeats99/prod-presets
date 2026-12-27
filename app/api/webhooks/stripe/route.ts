import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import {
  sendWelcomeEmail,
  sendPaymentFailedEmail,
  sendCancellationEmail,
} from "@/lib/emails";
import type { ProfileSubscriptionPlan } from "@/lib/plans";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-03-31.basil" as Stripe.LatestApiVersion,
});

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const TRIAL_CREDITS = 10;

interface PriceGrantInfo {
  credits: number;
  plan: ProfileSubscriptionPlan;
  isLegacy: boolean;
}

function getTrialFeePriceId(): string | null {
  return process.env.STRIPE_PRICE_TRIAL_FEE || null;
}

function getGrantInfoByPriceId(priceId?: string | null): PriceGrantInfo | undefined {
  if (!priceId) return undefined;

  const map: Record<string, PriceGrantInfo> = {};

  if (process.env.STRIPE_PRICE_BEGINNER_MONTHLY) {
    map[process.env.STRIPE_PRICE_BEGINNER_MONTHLY] = {
      credits: 60,
      plan: "beginner_monthly",
      isLegacy: false,
    };
  }
  if (process.env.STRIPE_PRICE_BEGINNER_YEARLY) {
    map[process.env.STRIPE_PRICE_BEGINNER_YEARLY] = {
      credits: 60,
      plan: "beginner_yearly",
      isLegacy: false,
    };
  }
  if (process.env.STRIPE_PRICE_PRO_MONTHLY) {
    map[process.env.STRIPE_PRICE_PRO_MONTHLY] = {
      credits: 120,
      plan: "pro_monthly",
      isLegacy: false,
    };
  }
  if (process.env.STRIPE_PRICE_PRO_YEARLY) {
    map[process.env.STRIPE_PRICE_PRO_YEARLY] = {
      credits: 120,
      plan: "pro_yearly",
      isLegacy: false,
    };
  }

  // Legacy "Virtual Presets Membership" prices kept intact for existing subscriber renewals
  if (process.env.STRIPE_PRICE_MONTHLY) {
    map[process.env.STRIPE_PRICE_MONTHLY] = {
      credits: 50,
      plan: "monthly",
      isLegacy: true,
    };
  }
  if (process.env.STRIPE_PRICE_ANNUAL) {
    map[process.env.STRIPE_PRICE_ANNUAL] = {
      credits: 600,
      plan: "annual",
      isLegacy: true,
    };
  }

  return map[priceId];
}

type FlexibleLineItem = {
  price?: { id?: string };
  pricing?: { price_details?: { price?: string } };
};

type FlexibleInvoice = Stripe.Invoice & {
  parent?: {
    subscription_details?: {
      subscription?: string | { id?: string };
    };
  };
};

type FlexibleSubscription = Stripe.Subscription & {
  current_period_end?: number;
  items?: {
    data?: Array<{ current_period_end?: number; price?: { id?: string } }>;
  };
};

function extractInvoicePriceIds(invoice: FlexibleInvoice): string[] {
  const ids: string[] = [];
  for (const rawLine of invoice.lines?.data ?? []) {
    const line = rawLine as unknown as FlexibleLineItem;
    const priceId = line?.pricing?.price_details?.price || line?.price?.id;
    if (priceId && !ids.includes(priceId)) {
      ids.push(priceId);
    }
  }
  return ids;
}

function getSubscriptionPeriodEndIso(sub?: FlexibleSubscription | null): string | null {
  if (!sub) return null;
  const periodEndSec =
    sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? sub.trial_end;
  return periodEndSec ? new Date(periodEndSec * 1000).toISOString() : null;
}

async function syncProfileSubscriptionFields(params: {
  userId?: string | null;
  customerId?: string | null;
  status?: string | null;
  plan?: ProfileSubscriptionPlan | null;
  periodEndIso?: string | null;
  markTrialUsed?: boolean;
}) {
  const payload: Record<string, unknown> = {};
  if (params.status) payload.subscription_status = params.status;
  if (params.plan) payload.subscription_plan = params.plan;
  if (params.customerId) payload.stripe_customer_id = params.customerId;
  if (params.periodEndIso !== undefined) payload.current_period_end = params.periodEndIso;
  if (params.markTrialUsed) payload.has_used_trial = true;

  if (Object.keys(payload).length === 0) return;

  const runUpdate = async (fields: Record<string, unknown>) => {
    if (params.userId) {
      return supabaseAdmin.from("profiles").update(fields).eq("id", params.userId);
    }
    if (params.customerId) {
      return supabaseAdmin
        .from("profiles")
        .update(fields)
        .eq("stripe_customer_id", params.customerId);
    }
    return { error: null };
  };

  const { error } = await runUpdate(payload);
  if (error && params.markTrialUsed && error.message?.includes("has_used_trial")) {
    // Graceful fallback if the `has_used_trial` migration hasn't been executed yet
    console.warn("profiles.has_used_trial column missing; retrying profile sync without it.");
    const fallbackPayload = { ...payload };
    delete fallbackPayload.has_used_trial;
    await runUpdate(fallbackPayload);
  } else if (error) {
    console.error("Failed to sync profile subscription fields:", error);
  }
}

async function resolveCustomerEmail(params: {
  sessionEmail?: string | null;
  invoiceEmail?: string | null;
  customerId?: string | null;
  userId?: string | null;
}): Promise<string | null> {
  if (params.sessionEmail) return params.sessionEmail;
  if (params.invoiceEmail) return params.invoiceEmail;

  if (params.customerId) {
    const customer = await stripe.customers.retrieve(params.customerId);
    if (!("deleted" in customer) && customer.email) {
      return customer.email;
    }
  }

  if (params.userId) {
    const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(params.userId);
    if (userRes?.user?.email) {
      return userRes.user.email;
    }
  }

  return null;
}

async function resolveOrCreateUser(params: {
  existingUserId?: string;
  customerId?: string | null;
  email?: string | null;
}): Promise<string | null> {
  if (params.existingUserId) return params.existingUserId;

  if (params.customerId) {
    const { data: byCustomer } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", params.customerId)
      .maybeSingle();
    if (byCustomer?.id) return byCustomer.id;
  }

  const normalizedEmail = params.email?.trim().toLowerCase();
  if (!normalizedEmail) return null;

  const { data: created, error: createError } =
    await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      email_confirm: true,
    });

  if (created?.user?.id) {
    return created.user.id;
  }

  if (createError) {
    const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const existing = listData?.users?.find(
      (u) => u.email?.toLowerCase() === normalizedEmail
    );
    if (existing?.id) return existing.id;

    console.error("Failed to create or locate Supabase user:", createError);
  }

  return null;
}

export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const customerId =
        typeof session.customer === "string" ? session.customer : session.customer?.id || null;
      const customerEmail =
        session.customer_details?.email || session.customer_email || null;

      // 1. Handle one-time member instant credit top-up
      if (session.metadata?.kind === "credit_topup" && session.payment_status === "paid") {
        const topupCredits = Math.max(1, Number(session.metadata?.credits || 50));
        const userId = await resolveOrCreateUser({
          existingUserId: session.client_reference_id || session.metadata?.user_id,
          customerId,
          email: customerEmail,
        });

        if (userId) {
          const { data: alreadyProcessed } = await supabaseAdmin
            .from("stripe_topup_sessions")
            .select("session_id")
            .eq("session_id", session.id)
            .maybeSingle();

          if (!alreadyProcessed) {
            const { data: profileRow } = await supabaseAdmin
              .from("profiles")
              .select("credits")
              .eq("id", userId)
              .single();

            const nextCredits = (profileRow?.credits ?? 0) + topupCredits;

            const { error: updateErr } = await supabaseAdmin
              .from("profiles")
              .update({
                credits: nextCredits,
                ...(customerId ? { stripe_customer_id: customerId } : {}),
              })
              .eq("id", userId);

            if (updateErr) {
              console.error("Failed to add top-up credits:", updateErr);
              return NextResponse.json({ error: updateErr.message }, { status: 500 });
            }

            await supabaseAdmin.from("stripe_topup_sessions").insert({
              session_id: session.id,
              user_id: userId,
              credits_added: topupCredits,
            });
          }
        }

        return NextResponse.json({ received: true });
      }

      // 2. Handle subscription / $1 7-day trial checkout completion
      const subId =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id;

      const userId = await resolveOrCreateUser({
        existingUserId: session.client_reference_id || session.metadata?.user_id,
        customerId,
        email: customerEmail,
      });

      if (userId && subId) {
        const sub = (await stripe.subscriptions.retrieve(subId)) as FlexibleSubscription;

        if (!sub.metadata?.user_id) {
          await stripe.subscriptions.update(subId, {
            metadata: {
              ...sub.metadata,
              user_id: userId,
            },
          });
        }

        const priceId = sub.items?.data?.[0]?.price?.id;
        const grantInfo = getGrantInfoByPriceId(priceId);
        const invoiceId =
          typeof session.invoice === "string" ? session.invoice : session.invoice?.id;
        const periodEndIso = getSubscriptionPeriodEndIso(sub);

        const isTrialStart =
          sub.status === "trialing" ||
          session.metadata?.is_trial === "true" ||
          session.metadata?.plan === "trial";

        if (isTrialStart) {
          const trialPlan: ProfileSubscriptionPlan = grantInfo?.plan || "beginner_monthly";

          if (invoiceId) {
            const { error } = await supabaseAdmin.rpc("grant_subscription_credits", {
              p_invoice_id: invoiceId,
              p_user_id: userId,
              p_credits: TRIAL_CREDITS,
              p_plan: trialPlan,
              p_customer_id: customerId,
              p_period_end: periodEndIso,
            });
            if (error) {
              console.error("Failed to grant initial trial credits:", error);
              return NextResponse.json({ error: error.message }, { status: 500 });
            }
          }

          await syncProfileSubscriptionFields({
            userId,
            customerId,
            status: sub.status || "trialing",
            plan: trialPlan,
            periodEndIso,
            markTrialUsed: true,
          });
        } else if (grantInfo && invoiceId) {
          const { error } = await supabaseAdmin.rpc("grant_subscription_credits", {
            p_invoice_id: invoiceId,
            p_user_id: userId,
            p_credits: grantInfo.credits,
            p_plan: grantInfo.plan,
            p_customer_id: customerId,
            p_period_end: periodEndIso,
          });
          if (error) {
            console.error("Failed to grant initial subscription credits:", error);
            return NextResponse.json({ error: error.message }, { status: 500 });
          }

          await syncProfileSubscriptionFields({
            userId,
            customerId,
            status: sub.status || "active",
            plan: grantInfo.plan,
            periodEndIso,
          });
        }

        // Award the exclusive Founder badge if fewer than 100 spots have been claimed
        const { error: founderError } = await supabaseAdmin.rpc("assign_founder_badge", {
          p_user_id: userId,
        });
        if (founderError) {
          console.warn("Failed to evaluate Founder badge:", founderError.message);
        }

        const welcomeEmail = await resolveCustomerEmail({
          sessionEmail: customerEmail,
          customerId,
          userId,
        });
        if (welcomeEmail) {
          await sendWelcomeEmail(welcomeEmail, event.id, {
            isTrial: isTrialStart,
            credits: isTrialStart ? TRIAL_CREDITS : grantInfo?.credits,
          });
        }
      }
    }

    if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object as FlexibleInvoice;
      const invoicePriceIds = extractInvoicePriceIds(invoice);
      const trialFeePriceId = getTrialFeePriceId();

      const customerId =
        typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id || null;

      const parentSub = invoice.parent?.subscription_details?.subscription;
      const rawSub =
        (typeof parentSub === "string" ? parentSub : parentSub?.id) ||
        (typeof invoice.subscription === "string"
          ? invoice.subscription
          : invoice.subscription?.id);

      let sub: FlexibleSubscription | null = null;
      let userId: string | null = null;
      let periodEndIso: string | null = null;

      if (rawSub) {
        sub = (await stripe.subscriptions.retrieve(rawSub)) as FlexibleSubscription;
        userId = await resolveOrCreateUser({
          existingUserId: sub.metadata?.user_id,
          customerId,
          email: invoice.customer_email,
        });

        if (userId && !sub.metadata?.user_id) {
          await stripe.subscriptions.update(rawSub, {
            metadata: {
              ...sub.metadata,
              user_id: userId,
            },
          });
        }

        periodEndIso = getSubscriptionPeriodEndIso(sub);
      }

      if (userId && invoice.id) {
        const hasTrialFeeLine = Boolean(
          trialFeePriceId && invoicePriceIds.includes(trialFeePriceId)
        );
        const isTrialInvoice =
          hasTrialFeeLine ||
          (sub?.status === "trialing" && invoice.billing_reason === "subscription_create");

        if (isTrialInvoice) {
          const subPriceId = sub?.items?.data?.[0]?.price?.id;
          const trialPlan: ProfileSubscriptionPlan =
            getGrantInfoByPriceId(subPriceId)?.plan || "beginner_monthly";

          const { error } = await supabaseAdmin.rpc("grant_subscription_credits", {
            p_invoice_id: invoice.id,
            p_user_id: userId,
            p_credits: TRIAL_CREDITS,
            p_plan: trialPlan,
            p_customer_id: customerId,
            p_period_end: periodEndIso,
          });
          if (error) {
            console.error("Failed to grant trial invoice credits:", error);
            return NextResponse.json({ error: error.message }, { status: 500 });
          }

          await syncProfileSubscriptionFields({
            userId,
            customerId,
            status: sub?.status || "trialing",
            plan: trialPlan,
            periodEndIso,
            markTrialUsed: true,
          });
        } else {
          // Regular payment, trial-to-paid Beginner Monthly conversion, or legacy renewal
          const recurringPriceId =
            invoicePriceIds.find((id) => id !== trialFeePriceId && getGrantInfoByPriceId(id)) ||
            sub?.items?.data?.[0]?.price?.id;

          const grantInfo = getGrantInfoByPriceId(recurringPriceId);

          if (grantInfo) {
            const { error } = await supabaseAdmin.rpc("grant_subscription_credits", {
              p_invoice_id: invoice.id,
              p_user_id: userId,
              p_credits: grantInfo.credits,
              p_plan: grantInfo.plan,
              p_customer_id: customerId,
              p_period_end: periodEndIso,
            });
            if (error) {
              console.error("Failed to grant subscription credits:", error);
              return NextResponse.json({ error: error.message }, { status: 500 });
            }

            await syncProfileSubscriptionFields({
              userId,
              customerId,
              status: sub?.status || "active",
              plan: grantInfo.plan,
              periodEndIso,
            });
          }
        }
      }
    }

    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object as FlexibleInvoice;
      const customerId =
        typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id || null;
      const failEmail = await resolveCustomerEmail({
        invoiceEmail: invoice.customer_email,
        customerId,
      });
      if (failEmail) {
        await sendPaymentFailedEmail(failEmail, event.id);
      }
    }

    if (
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const sub = event.data.object as FlexibleSubscription;
      const customerId =
        typeof sub.customer === "string" ? sub.customer : sub.customer?.id || null;
      const userId = sub.metadata?.user_id;
      const periodEndIso = getSubscriptionPeriodEndIso(sub);
      const subPriceId = sub.items?.data?.[0]?.price?.id;
      const mappedPlan = getGrantInfoByPriceId(subPriceId)?.plan;

      await syncProfileSubscriptionFields({
        userId,
        customerId,
        status: sub.status,
        plan: mappedPlan ?? undefined,
        periodEndIso,
        markTrialUsed: sub.status === "trialing",
      });

      if (event.type === "customer.subscription.deleted") {
        const cancelEmail = await resolveCustomerEmail({
          customerId,
          userId,
        });
        if (cancelEmail) {
          await sendCancellationEmail(cancelEmail, event.id);
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
}
