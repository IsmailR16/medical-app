"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import {
  LayoutDashboard,
  Users,
  MessagesSquare,
  Wallet,
  ClipboardCheck,
  FileText,
  MessageCircle,
  ArrowLeft,
  LogOut,
  ShieldCheck,
} from "lucide-react";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};

const NAV: NavItem[] = [
  { href: "/admin", label: "Översikt", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Användare", icon: Users },
  { href: "/admin/sessions", label: "Sessioner", icon: MessagesSquare },
  { href: "/admin/costs", label: "AI-kostnader", icon: Wallet },
  { href: "/admin/evaluations", label: "Utvärderingar", icon: ClipboardCheck },
  { href: "/admin/cases", label: "Fall", icon: FileText },
  { href: "/admin/feedback", label: "Feedback", icon: MessageCircle },
];

function useIsActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** Desktop vertical sidebar (dark). Hidden below md. */
export function AdminSidebar({ email }: { email: string }) {
  const isActive = useIsActive();
  const { signOut } = useClerk();

  return (
    <aside className="hidden md:flex flex-col w-60 shrink-0 h-[100dvh] sticky top-0 bg-[#1d3557] text-white">
      <div className="px-5 py-5 flex items-center gap-2.5 border-b border-white/[0.06]">
        <div className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] grid place-items-center">
          <ShieldCheck className="w-4 h-4 text-[#a8dadc]" strokeWidth={1.5} />
        </div>
        <div>
          <p className="text-[14px] font-bold tracking-tight leading-none">Admin</p>
          <p className="text-[10px] text-white/40 mt-1">Diagnostika</p>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV.map(({ href, label, icon: Icon, exact }) => {
          const active = isActive(href, exact);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                active
                  ? "bg-white/[0.08] text-white"
                  : "text-white/50 hover:bg-white/[0.06] hover:text-white/80"
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.5} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-white/[0.06] space-y-1">
        <Link
          href="/dashboard"
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-white/50 hover:bg-white/[0.06] hover:text-white/80 transition-all duration-300"
        >
          <ArrowLeft className="w-[18px] h-[18px] shrink-0" strokeWidth={1.5} />
          Till appen
        </Link>
        <button
          onClick={() => signOut()}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-white/50 hover:bg-white/[0.06] hover:text-white/80 transition-all duration-300 cursor-pointer"
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" strokeWidth={1.5} />
          Logga ut
        </button>
        <p className="px-3 pt-2 text-[10px] text-white/30 truncate" title={email}>
          {email}
        </p>
      </div>
    </aside>
  );
}

/** Mobile top bar with horizontal scrollable nav. Hidden at md+. */
export function AdminMobileNav() {
  const isActive = useIsActive();

  return (
    <div className="md:hidden sticky top-0 z-30 bg-[#1d3557] text-white">
      <div className="px-4 py-3 flex items-center gap-2 border-b border-white/[0.06]">
        <ShieldCheck className="w-4 h-4 text-[#a8dadc]" strokeWidth={1.5} />
        <span className="text-[14px] font-bold tracking-tight">Admin</span>
        <Link href="/dashboard" className="ml-auto text-[12px] text-white/50 hover:text-white">
          Till appen
        </Link>
      </div>
      <nav className="flex gap-1 px-3 py-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {NAV.map(({ href, label, exact }) => {
          const active = isActive(href, exact);
          return (
            <Link
              key={href}
              href={href}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors ${
                active ? "bg-white/[0.1] text-white" : "text-white/50"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
