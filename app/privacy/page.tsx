import type { Metadata } from "next";
import { LegalPageLayout } from "@/app/_components/LegalPageLayout";

export const metadata: Metadata = {
  title: "Privacy Policy — Virtual Presets",
  description: "Virtual Presets Privacy Policy.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout title="Privacy Policy" activeHref="/privacy">
      <p>
        We collect only the account information needed to authenticate your studio library (email
        address), track your credit balance and unlocked presets, and process subscription billing
        securely through Stripe.
      </p>
      <p>
        Payment card details are processed directly by Stripe and are never stored on Virtual
        Presets servers. We never sell your personal data to third parties.
      </p>
      <p>
        To request account or data deletion, contact{" "}
        <a
          href="mailto:support@virtualpresets.com"
          className="text-blue-400 hover:text-blue-300 underline"
        >
          support@virtualpresets.com
        </a>
        .
      </p>
    </LegalPageLayout>
  );
}
