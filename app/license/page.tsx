import type { Metadata } from "next";
import { LegalPageLayout } from "@/app/_components/LegalPageLayout";

export const metadata: Metadata = {
  title: "Royalty-Free Commercial License — Virtual Presets",
  description: "Virtual Presets Royalty-Free Commercial License.",
};

export default function LicensePage() {
  return (
    <LegalPageLayout title="Royalty-Free Commercial License" activeHref="/license">
      <p>
        Every preset unlocked on Virtual Presets includes a worldwide, perpetual, non-exclusive,
        100% royalty-free commercial license.
      </p>
      <p>
        <strong className="text-white">Permitted Uses:</strong> You may use downloaded presets in
        unlimited commercial and non-commercial music releases, beats, film/TV sync placements, video
        games, and live performances without owing royalties.
      </p>
      <p>
        <strong className="text-white">Restrictions:</strong> You may not resell, share,
        redistribute, or repackage individual preset files (.labx, .SerumPreset, .fxp, .vital) as
        part of another sound pack or sample library.
      </p>
    </LegalPageLayout>
  );
}
