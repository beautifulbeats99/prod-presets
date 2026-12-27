import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM_EMAIL = "Virtual Presets <hello@virtualpresets.com>";
const SITE_URL = "https://www.virtualpresets.com";

function emailShell(
  badge: string,
  heading: string,
  bodyHtml: string,
  ctaLabel: string,
  ctaHref: string
) {
  return `
    <div style="background-color:#09090b;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:36px 20px;">
      <div style="max-width:480px;margin:0 auto;background-color:#111216;border:1px solid #27272a;border-radius:16px;padding:32px;">
        <div style="font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;margin-bottom:12px;">
          ${badge}
        </div>
        <h1 style="font-size:20px;font-weight:700;margin:0 0 12px;color:#ffffff;">
          ${heading}
        </h1>
        <div style="font-size:14px;line-height:1.6;color:#a1a1aa;margin:0 0 24px;">
          ${bodyHtml}
        </div>
        <a href="${ctaHref}" style="display:inline-block;background-color:#2563eb;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:10px;">
          ${ctaLabel}
        </a>
        <p style="font-size:12px;line-height:1.5;color:#71717a;margin:24px 0 0;">
          Questions? Reply directly to this email or contact hello@virtualpresets.com.
        </p>
      </div>
    </div>
  `;
}

async function sendResendEmail(payload: {
  to: string;
  subject: string;
  html: string;
  idempotencyKey?: string;
}) {
  if (!payload.to || !process.env.RESEND_API_KEY) return;

  const { error } = await resend.emails.send(
    {
      from: FROM_EMAIL,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
      replyTo: "hello@virtualpresets.com",
    },
    payload.idempotencyKey
      ? { headers: { "Idempotency-Key": payload.idempotencyKey } }
      : undefined
  );

  if (error) {
    console.error("Resend email error:", error);
  }
}

export async function sendWelcomeEmail(
  to: string,
  eventId?: string,
  options?: { isTrial?: boolean; credits?: number }
) {
  const isTrial = options?.isTrial ?? true;
  const credits = options?.credits ?? (isTrial ? 10 : 60);
  const presetCount = Math.floor(credits / 2);

  const subject = isTrial
    ? "Welcome to Virtual Presets — your 10 starter credits are ready"
    : `Welcome to Virtual Presets — your ${credits} credits are ready`;

  const heading = isTrial
    ? "Your 10 starter credits are ready."
    : `Your ${credits} credits are ready.`;

  const introLine = isTrial
    ? `Welcome to Virtual Presets! Your $1 7-day trial is active and your <strong style="color:#ffffff;">10 starter credits (5 presets)</strong> are loaded in your account.`
    : `Welcome to Virtual Presets! Your membership is active and your <strong style="color:#ffffff;">${credits} credits (${presetCount} presets)</strong> are loaded in your account.`;

  await sendResendEmail({
    to,
    subject,
    idempotencyKey: eventId ? `welcome-${eventId}` : undefined,
    html: emailShell(
      "Virtual Presets",
      heading,
      `<p style="margin:0 0 12px;">${introLine}</p>
       <p style="margin:0;">Open Virtual Presets on your studio computer to audition sounds live with your MIDI keyboard or interactive Piano Roll—and drop patches straight into <strong style="color:#ffffff;">Serum, Vital, or Analog Lab</strong>.</p>`,
      "Open Library on Desktop",
      `${SITE_URL}/presets`
    ),
  });
}

export async function sendPaymentFailedEmail(to: string, eventId?: string) {
  await sendResendEmail({
    to,
    subject: "Action needed: Virtual Presets renewal payment failed",
    idempotencyKey: eventId ? `payment-failed-${eventId}` : undefined,
    html: emailShell(
      "Billing Notice",
      "We couldn't process your renewal payment",
      `<p style="margin:0;">Your latest Virtual Presets subscription payment didn't go through. Please update your payment method in your account so your membership and credits stay uninterrupted.</p>`,
      "Update Payment Method",
      SITE_URL
    ),
  });
}

export async function sendCancellationEmail(to: string, eventId?: string) {
  await sendResendEmail({
    to,
    subject: "Your Virtual Presets membership has ended",
    idempotencyKey: eventId ? `cancellation-${eventId}` : undefined,
    html: emailShell(
      "Membership Update",
      "Your subscription has been canceled",
      `<p style="margin:0;">This confirms your Virtual Presets membership has ended. You won't be billed again, and you're always welcome back whenever you want fresh presets.</p>`,
      "Visit Virtual Presets",
      SITE_URL
    ),
  });
}
