import { NextResponse } from "next/server";
import Stripe from "stripe";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-03-31.basil" as Stripe.LatestApiVersion,
});

const PLAN_PRICES: Record<"monthly" | "annual", string | undefined> = {
  monthly: process.env.STRIPE_PRICE_MONTHLY,
  annual: process.env.STRIPE_PRICE_ANNUAL,
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      mode?: "subscription" | "topup";
      plan?: "monthly" | "annual";
    };

    const checkoutMode = body.mode === "topup" ? "topup" : "subscription";
    const plan: "monthly" | "annual" =
      body.plan === "monthly" ? "monthly" : "annual";

    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: () => {},
        },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "https://www.virtualpresets.com";

    // 1. Member-only Instant Credit Top-Up ($7.99 for 50 Credits)
    if (checkoutMode === "topup") {
      if (!user) {
        return NextResponse.json(
          { error: "Please sign in to top up credits." },
          { status: 401 }
        );
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("subscription_status, stripe_customer_id")
        .eq("id", user.id)
        .single();

      const isActiveMember =
        profile?.subscription_status === "active" ||
        profile?.subscription_status === "trialing";

      if (profileError || !profile || !isActiveMember) {
        return NextResponse.json(
          {
            error:
              "Instant credit top-ups ($7.99 / 50 credits) are available exclusively to active members.",
          },
          { status: 403 }
        );
      }

      const topupPriceId =
        process.env.STRIPE_PRICE_TOPUP_50 || process.env.STRIPE_PRICE_TOPUP_100;
      const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = topupPriceId
        ? { price: topupPriceId, quantity: 1 }
        : {
            price_data: {
              currency: "usd",
              unit_amount: 799,
              product_data: {
                name: "Virtual Presets — 50 Instant Credits Top-Up",
                description:
                  "Member-exclusive instant credit bundle (25 presets). Credits roll over while active.",
                tax_code: "txcd_10402100",
              },
            },
            quantity: 1,
          };

      const topupMetadata: Record<string, string> = {
        kind: "credit_topup",
        credits: "50",
        user_id: user.id,
      };

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [lineItem],
        ...(profile.stripe_customer_id
          ? { customer: profile.stripe_customer_id }
          : user.email
            ? { customer_email: user.email }
            : {}),
        client_reference_id: user.id,
        metadata: topupMetadata,
        success_url: `${siteUrl}/?checkout=success&topup=1&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${siteUrl}/?checkout=canceled`,
      });

      return NextResponse.json({ url: session.url });
    }

    // 2. Recurring Membership Subscription (Monthly / Annual)
    const priceId = PLAN_PRICES[plan];

    if (!priceId) {
      return NextResponse.json(
        { error: `Missing Stripe Price ID for plan: ${plan}` },
        { status: 400 }
      );
    }

    let stripeCustomerId: string | undefined;
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("stripe_customer_id")
        .eq("id", user.id)
        .single();

      stripeCustomerId = profile?.stripe_customer_id || undefined;
    }

    const metadata: Record<string, string> = {
      kind: "membership_subscription",
      plan,
      ...(user ? { user_id: user.id } : {}),
    };

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      ...(stripeCustomerId
        ? { customer: stripeCustomerId }
        : user?.email
          ? { customer_email: user.email }
          : {}),
      ...(user ? { client_reference_id: user.id } : {}),
      subscription_data: {
        metadata,
      },
      metadata,
      success_url: `${siteUrl}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/?checkout=canceled`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Stripe checkout error:", err);
    const message =
      err instanceof Error ? err.message : "Failed to create checkout session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
