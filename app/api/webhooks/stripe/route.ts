import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import {
  sendWelcomeEmail,
  sendPaymentFailedEmail,
  sendCancellationEmail,
} from "@/lib/emails";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-03-31.basil" as Stripe.LatestApiVersion,
});

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const LAUNCH_BONUS_CREDITS = 10;

const CREDITS_BY_PRICE: Record<string, { credits: number; plan: "monthly" | "annual" }> = {
  [process.env.STRIPE_PRICE_MONTHLY || ""]: { credits: 100, plan: "monthly" },
  [process.env.STRIPE_PRICE_ANNUAL || ""]: { credits: 1200, plan: "annual" },
};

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

      // Handle one-time member instant credit top-up
      if (session.metadata?.kind === "credit_topup" && session.payment_status === "paid") {
        const topupCredits = Math.max(1, Number(session.metadata?.credits || 100));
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
        const grantInfo = priceId ? CREDITS_BY_PRICE[priceId] : undefined;
        const invoiceId =
          typeof session.invoice === "string" ? session.invoice : session.invoice?.id;
        const periodEndSec =
          sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
        const periodEndIso = periodEndSec
          ? new Date(periodEndSec * 1000).toISOString()
          : null;

        if (grantInfo && invoiceId) {
          const { error } = await supabaseAdmin.rpc("grant_subscription_credits", {
            p_invoice_id: invoiceId,
            p_user_id: userId,
            p_credits: grantInfo.credits + LAUNCH_BONUS_CREDITS,
            p_plan: grantInfo.plan,
            p_customer_id: customerId,
            p_period_end: periodEndIso,
          });
          if (error) {
            console.error("Failed to grant initial subscription credits:", error);
            return NextResponse.json({ error: error.message }, { status: 500 });
          }
        }

        const welcomeEmail = await resolveCustomerEmail({
          sessionEmail: customerEmail,
          customerId,
          userId,
        });
        if (welcomeEmail) {
          await sendWelcomeEmail(welcomeEmail, event.id);
        }
      }
    }

    if (event.type === "invoice.paid") {
      const invoice = event.data.object as FlexibleInvoice;
      const lineItem = invoice.lines.data[0] as unknown as FlexibleLineItem | undefined;
      const priceId = lineItem?.pricing?.price_details?.price || lineItem?.price?.id;

      const grantInfo = priceId ? CREDITS_BY_PRICE[priceId] : undefined;
      const customerId =
        typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id || null;

      const parentSub = invoice.parent?.subscription_details?.subscription;
      const rawSub =
        (typeof parentSub === "string" ? parentSub : parentSub?.id) ||
        (typeof invoice.subscription === "string"
          ? invoice.subscription
          : invoice.subscription?.id);

      let userId: string | null = null;
      let periodEndIso: string | null = null;

      if (rawSub) {
        const sub = (await stripe.subscriptions.retrieve(rawSub)) as FlexibleSubscription;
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

        const periodEndSec =
          sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
        if (periodEndSec) {
          periodEndIso = new Date(periodEndSec * 1000).toISOString();
        }
      }

      if (userId && grantInfo && invoice.id) {
        const isInitialInvoice = invoice.billing_reason === "subscription_create";
        const totalCredits = isInitialInvoice
          ? grantInfo.credits + LAUNCH_BONUS_CREDITS
          : grantInfo.credits;

        const { error } = await supabaseAdmin.rpc("grant_subscription_credits", {
          p_invoice_id: invoice.id,
          p_user_id: userId,
          p_credits: totalCredits,
          p_plan: grantInfo.plan,
          p_customer_id: customerId,
          p_period_end: periodEndIso,
        });
        if (error) {
          console.error("Failed to grant subscription credits:", error);
          return NextResponse.json({ error: error.message }, { status: 500 });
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
      const periodEndSec =
        sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;

      const updatePayload = {
        subscription_status: sub.status,
        current_period_end: periodEndSec ? new Date(periodEndSec * 1000).toISOString() : null,
      };

      if (userId) {
        await supabaseAdmin.from("profiles").update(updatePayload).eq("id", userId);
      } else if (customerId) {
        await supabaseAdmin
          .from("profiles")
          .update(updatePayload)
          .eq("stripe_customer_id", customerId);
      }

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
