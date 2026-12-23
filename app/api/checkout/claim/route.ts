import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-03-31.basil" as Stripe.LatestApiVersion,
});

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { sessionId } = (await req.json()) as { sessionId?: string };

    if (!sessionId || !sessionId.startsWith("cs_")) {
      return NextResponse.json(
        { error: "Invalid checkout session ID" },
        { status: 400 }
      );
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);

    const isPaid =
      session.status === "complete" &&
      (session.payment_status === "paid" ||
        session.payment_status === "no_payment_required");

    if (!isPaid) {
      return NextResponse.json(
        { error: "Checkout session is not completed" },
        { status: 400 }
      );
    }

    const kind = session.metadata?.kind || "membership_subscription";

    // Member top-ups happen while already signed in—no magiclink or password modal needed
    if (kind === "credit_topup") {
      return NextResponse.json({
        kind: "credit_topup",
        credits: Number(session.metadata?.credits || 50),
      });
    }

    const email = (
      session.customer_details?.email || session.customer_email
    )
      ?.trim()
      .toLowerCase();

    if (!email) {
      return NextResponse.json(
        { error: "No customer email found on checkout session" },
        { status: 400 }
      );
    }

    // Generates a one-time magiclink token (and creates the auth user if the webhook hasn't finished yet)
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });

    if (error || !data?.properties?.hashed_token) {
      console.error("Failed to generate claim link:", error);
      return NextResponse.json(
        { error: "Failed to create login session" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      kind: "membership_subscription",
      tokenHash: data.properties.hashed_token,
      email,
      plan: session.metadata?.plan || "beginner_monthly",
      amountTotal:
        typeof session.amount_total === "number" ? session.amount_total / 100 : undefined,
    });
  } catch (err) {
    console.error("Checkout claim error:", err);
    const message =
      err instanceof Error ? err.message : "Failed to claim checkout session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
