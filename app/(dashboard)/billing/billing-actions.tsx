"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

interface BillingActionsProps {
  mode: "upgrade" | "manage";
  interval?: "monthly" | "yearly";
}

export default function BillingActions({ mode, interval = "monthly" }: BillingActionsProps) {
  const t = useTranslations("dashboard.billingActions");
  const [loading, setLoading] = useState(false);

  async function handleUpgrade() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planType: `pro_${interval}` }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? t("checkoutFailedError"));
        return;
      }
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      toast.error(t("networkError"));
    } finally {
      setLoading(false);
    }
  }

  async function handleManage() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? t("portalFailedError"));
        return;
      }
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      toast.error(t("networkError"));
    } finally {
      setLoading(false);
    }
  }

  if (mode === "manage") {
    return (
      <Button variant="outline" disabled={loading} onClick={handleManage}>
        {loading ? t("loading") : t("manageSubscription")}
      </Button>
    );
  }

  return (
    <Button className="w-full mt-4" disabled={loading} onClick={handleUpgrade}>
      {loading ? t("loading") : t("upgradeToPro")}
    </Button>
  );
}
