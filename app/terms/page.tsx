import type { Metadata } from "next";
import { LegalPageLayout } from "@/app/_components/LegalPageLayout";

export const metadata: Metadata = {
  title: "Terms of Service — Virtual Presets",
  description: "Virtual Presets Terms of Service.",
};

export default function TermsOfServicePage() {
  return (
    <LegalPageLayout title="Terms of Service" activeHref="/terms">
      <p>
        Virtual Presets memberships are billed recurringly (monthly or annually) via Stripe. Credits
        are added to your account upon payment and roll over as long as your subscription remains
        active.
      </p>
      <p>
        You may cancel or change your plan at any time via the Stripe Billing Portal in your account
        drawer. Once a preset has been unlocked with credits and made available for download, credit
        redemptions are final.
      </p>
      <p>
        Questions or billing support: reach us anytime at{" "}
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
