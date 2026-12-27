"use client";

import { useAuthState } from "@/context/AuthContext";
import DailyPlanCard from "@/components/DailyPlanCard";

export default function ResolvedDailyPlan() {
  const { loading } = useAuthState();

  if (loading) {
    return <div aria-hidden="true" className="space-y-3">
      <div className="h-28 animate-pulse rounded-xl border border-border bg-card" />
      <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
    </div>;
  }

  return <DailyPlanCard />;
}
