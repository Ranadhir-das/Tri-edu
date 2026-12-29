"use client";

import React from "react";
import { PermissionDeniedView } from "@/components/ui/StateViews";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
      <PermissionDeniedView />
    </div>
  );
}
