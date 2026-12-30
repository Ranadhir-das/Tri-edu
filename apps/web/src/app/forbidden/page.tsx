"use client";

import React from "react";
import { PermissionDeniedView } from "@/components/ui/StateViews";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F6F5F0] p-4 sm:p-6">
      <PermissionDeniedView />
    </div>
  );
}
