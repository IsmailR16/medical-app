import Link from "next/link";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

export default async function Footer() {
  const t = await getTranslations("marketing");

  return (
    <footer className="bg-[#1D3557] text-white/70">
      <div className="mx-auto max-w-[1400px] px-6 py-16 md:py-20">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-12">
          {/* Brand */}
          <div className="col-span-2 md:col-span-4 space-y-4">
            <div className="flex items-center gap-2.5">
              <Image src="/Logo_white.svg" alt="" width={32} height={32} className="w-8 h-8" />
              <span className="text-[15px] font-bold tracking-tight text-white">Diagnostika</span>
            </div>
            <p className="text-[13px] leading-relaxed text-white/70 max-w-xs">
              {t("footer.tagline")}
            </p>
            <a
              href="mailto:kontakt@diagnostika.se"
              className="inline-block text-[13px] text-white/70 hover:text-white transition-colors duration-300"
            >
              kontakt@diagnostika.se
            </a>
          </div>

          {/* Om Diagnostika */}
          <div className="md:col-span-2 md:col-start-9">
            <p className="text-[11px] uppercase tracking-[0.15em] font-semibold text-white/50 mb-4">
              {t("footer.aboutHeading")}
            </p>
            <ul className="space-y-2.5">
              <li>
                <a
                  href="#funktioner"
                  className="text-[13px] hover:text-white transition-colors duration-300"
                >
                  {t("nav.features")}
                </a>
              </li>
              <li>
                <a
                  href="#hur-det-fungerar"
                  className="text-[13px] hover:text-white transition-colors duration-300"
                >
                  {t("nav.howItWorks")}
                </a>
              </li>
              <li>
                <a
                  href="#priser"
                  className="text-[13px] hover:text-white transition-colors duration-300"
                >
                  {t("nav.pricing")}
                </a>
              </li>
            </ul>
          </div>

          {/* Juridiskt */}
          <div className="md:col-span-2 md:col-start-11">
            <p className="text-[11px] uppercase tracking-[0.15em] font-semibold text-white/50 mb-4">
              {t("footer.legalHeading")}
            </p>
            <ul className="space-y-2.5">
              <li>
                <Link
                  href="/integritetspolicy"
                  className="text-[13px] hover:text-white transition-colors duration-300"
                >
                  {t("footer.privacyPolicy")}
                </Link>
              </li>
              <li>
                <Link
                  href="/anvandarvillkor"
                  className="text-[13px] hover:text-white transition-colors duration-300"
                >
                  {t("footer.termsOfService")}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Social + copyright */}
        <div className="mt-16 border-t border-white/10 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-[12px] text-white/50">
            {t("footer.copyright")}
          </p>
          {/* Social placeholders — not yet linked. Decorative spans (no href),
              hidden from assistive tech until real profiles exist. Avoids the
              "prohibited ARIA on generic role" failure that <a> without href
              caused. */}
          <div className="flex items-center gap-4" aria-hidden="true">
            <span className="text-white/30">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </span>
            <span className="text-white/30">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
