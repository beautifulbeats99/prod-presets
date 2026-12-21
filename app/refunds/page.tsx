import type { Metadata } from "next";
import { LegalPageLayout } from "@/app/_components/LegalPageLayout";

export const metadata: Metadata = {
  title: "Refund Policy — Virtual Presets",
  description: "Virtual Presets Refund Policy.",
};

export default function RefundPolicyPage() {
  return (
    <LegalPageLayout title="Refund Policy" activeHref="/refunds">
      <p>
        Thank you for purchasing from Virtual Presets. Due to the nature of digital products, all
        sales are final, and we do not offer refunds or exchanges once a product has been delivered.
        By completing your purchase, you acknowledge and agree to this no-refunds policy.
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
