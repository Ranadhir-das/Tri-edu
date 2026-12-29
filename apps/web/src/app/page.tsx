"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { LoadingSkeleton } from "@/components/ui/StateViews";

export default function HomePage() {
  const router = useRouter();
  const { me, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!me) {
      router.replace("/login");
      return;
    }
    if (me.user.is_platform_superadmin && !me.active_membership) {
      router.replace("/platform");
      return;
    }
    if (me.active_membership) {
      const cat = me.active_membership.role_category;
      if (cat === "TEACHER" || cat === "TEACHING_ASSISTANT") {
        router.replace("/teacher");
        return;
      }
      router.replace("/institute");
      return;
    }
    router.replace("/select-membership");
  }, [loading, me, router]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <LoadingSkeleton rows={3} />
    </div>
  );
}
