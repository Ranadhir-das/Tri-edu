"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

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
    <div className="mb-6 flex flex-col gap-3 border-b border-[#E2E8F0] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={`${crumb.label}-${idx}`}>
              {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" aria-hidden="true" /> : null}
              {crumb.href ? (
                <Link href={crumb.href} className="hover:text-[#0B1324] hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span className="font-medium text-[#334155]">{crumb.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
        <h1 className="text-xl font-semibold leading-tight tracking-tight text-[#0B1324] sm:text-2xl">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-[#475569]">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}
