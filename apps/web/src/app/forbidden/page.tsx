"use client";

import React from "react";
import { PermissionDeniedView } from "@/components/ui/StateViews";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F4F6F9] p-4 sm:p-6">
      <PermissionDeniedView />
    </div>
  );
}
