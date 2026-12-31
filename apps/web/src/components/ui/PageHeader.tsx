"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cleanDisplayName } from "@/lib/formatters";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function PageHeader({
  breadcrumbs,
  title,
  description,
  action,
}: {
  breadcrumbs: BreadcrumbItem[];
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 border-b border-[#E6E5E0] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#717680]">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#B4B6BE]" aria-hidden="true" /> : null}
                {crumb.href ? (
                  <Link href={crumb.href} className="transition-colors hover:text-[#14171A] hover:underline">
                    {cleanDisplayName(crumb.label, crumb.label)}
                  </Link>
                ) : (
                  <span className="font-medium text-[#525866]">
                    {cleanDisplayName(crumb.label, crumb.label)}
                  </span>
                )}
              </React.Fragment>
            ))}
          </nav>
        ) : null}
        <h1 className="font-editorial text-[22px] font-bold leading-snug tracking-[-0.025em] text-[#14171A] sm:text-[26px]">
          {cleanDisplayName(title, title)}
        </h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-[#525866]">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2.5">{action}</div> : null}
    </div>
  );
}
