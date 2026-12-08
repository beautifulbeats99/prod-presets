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
    const { plan } = (await req.json()) as { plan: "monthly" | "annual" };
    const priceId = PLAN_PRICES[plan];

    if (!priceId) {
      return NextResponse.json(
        { error: `Missing Stripe Price ID for plan: ${plan}` },
        { status: 400 }
      );
    }

    // Check if the visitor is already signed in (optional for Pay-First flow)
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

    let stripeCustomerId: string | undefined;
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("stripe_customer_id")
        .eq("id", user.id)
        .single();

      stripeCustomerId = profile?.stripe_customer_id || undefined;
    }

    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "https://www.virtualpresets.com";

    const metadata: Record<string, string> = {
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
