import type { Metadata } from "next";
import { getTranslations, getLocale } from "next-intl/server";
import HeroSection from "@/components/marketing/HeroSection";
import FeaturesSection from "@/components/marketing/FeaturesSection";
import HowItWorksSection from "@/components/marketing/HowItWorksSection";
import SocialProofSection from "@/components/marketing/SocialProofSection";
import BetaPricingSection from "@/components/marketing/BetaPricingSection";
import CTASection from "@/components/marketing/CTASection";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common.meta");
  return {
    title: t("title"),
    description: t("ogDescription"),
  };
}

export default async function LandingPage() {
  const t = await getTranslations("common.meta");
  const locale = await getLocale();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Diagnostika",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    description: t("jsonLdDescription"),
    url: "https://diagnostika.se",
    inLanguage: locale,
    offers: [
      {
        "@type": "Offer",
        price: "0",
        priceCurrency: "SEK",
        name: locale === "sv" ? "Gratis" : "Free",
      },
      {
        "@type": "Offer",
        price: "71",
        priceCurrency: "SEK",
        name: "Pro",
        billingPeriod: "P1M",
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HeroSection />
      <FeaturesSection />
      <HowItWorksSection />
      <SocialProofSection />
      <BetaPricingSection />
      <CTASection />
    </>
  );
}
