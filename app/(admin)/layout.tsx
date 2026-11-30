import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { JetBrains_Mono } from "next/font/google";
import { LocalizedClerkProvider } from "@/components/LocalizedClerkProvider";
import NextTopLoader from "nextjs-toploader";
import { getAdminUserId } from "@/lib/auth/admin";
import { getOrCreateUser } from "@/lib/auth/user";
import { AdminSidebar, AdminMobileNav } from "@/components/admin/AdminNav";
import ToastProvider from "@/components/ToastProvider";

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    template: "%s | Admin",
    default: "Admin | Diagnostika",
  },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Defense in depth: middleware already blocks non-admins, but re-check here
  // before rendering anything that runs cross-user service-role queries.
  const adminUserId = await getAdminUserId();
  if (!adminUserId) redirect("/dashboard");

  const user = await getOrCreateUser();
  const email = user?.email ?? "";

  return (
    <LocalizedClerkProvider>
      <NextTopLoader
        color="#457b9d"
        height={2.5}
        showSpinner={false}
        easing="ease"
        speed={250}
      />
      <ToastProvider />
      <div className={`${jetbrains.variable} flex min-h-[100dvh] bg-[#F9FAFB]`}>
        <AdminSidebar email={email} />
        <div className="flex-1 min-w-0 flex flex-col">
          <AdminMobileNav />
          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </div>
    </LocalizedClerkProvider>
  );
}
