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
    <div className="mb-6 flex flex-col gap-3 border-b border-[#E5E7EB] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6B7280]">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={`${crumb.label}-${idx}`}>
              {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" aria-hidden="true" /> : null}
              {crumb.href ? (
                <Link href={crumb.href} className="hover:text-[#111827] hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span className="font-medium text-[#44403C]">{crumb.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
        <h1 className="font-editorial text-2xl font-semibold leading-tight tracking-[-0.015em] text-[#111827] sm:text-[28px]">
          {title}
        </h1>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#4B5563]">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}
