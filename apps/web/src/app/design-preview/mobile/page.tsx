"use client";

import React from "react";
import { colors } from "@edtech/design-tokens";

function PhoneFrame({
  id,
  roleLabel,
  instituteName,
  heading,
  subtitle,
  cardGate,
  cardTitle,
  cardBody,
  tabs,
  activeTab,
  extraBanner,
}: {
  id: string;
  roleLabel: string;
  instituteName: string;
  heading: string;
  subtitle: string;
  cardGate: string;
  cardTitle: string;
  cardBody: string;
  tabs: string[];
  activeTab: string;
  extraBanner?: string;
}) {
  return (
    <div
      data-testid={id}
      className="flex w-full max-w-[360px] flex-col overflow-hidden rounded-2xl border-2 border-[#0F172A] bg-[#F4F6F9] shadow-sm"
    >
      <div className="border-b border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[#92400E]">
        Web Design Preview — Not Native Android/iOS Runtime Screenshot
      </div>
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 text-white"
        style={{ backgroundColor: colors.navy900 }}
      >
        <span className="truncate text-sm font-semibold">{instituteName}</span>
        <span
          className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold"
          style={{ backgroundColor: colors.teal700 }}
        >
          {roleLabel}
        </span>
      </div>

      <div className="min-h-[420px] flex-1 space-y-3 p-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0B1324]">{heading}</h2>
          <p className="text-xs text-[#475569]">{subtitle}</p>
        </div>

        {extraBanner ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <p className="text-[11px] font-semibold uppercase text-[#64748B]">Verified Linked Student(s)</p>
            <p className="mt-1 text-sm font-semibold text-[#0B1324]">{extraBanner}</p>
          </div>
        ) : null}

        <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <span className="inline-block rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
            {cardGate}
          </span>
          <h3 className="text-sm font-semibold text-[#0B1324]">{cardTitle}</h3>
          <p className="text-xs leading-5 text-[#475569]">{cardBody}</p>
        </div>
      </div>

      <nav className="grid grid-cols-5 border-t border-[#E2E8F0] bg-white px-1 py-2.5 text-center">
        {tabs.map((tab) => (
          <div
            key={tab}
            className={`text-[11px] font-medium ${
              tab === activeTab ? "font-semibold text-[#0F766E]" : "text-[#64748B]"
            }`}
          >
            {tab}
          </div>
        ))}
      </nav>
    </div>
  );
}

export default function MobileDesignPreviewPage() {
  return (
    <main id="main-content" className="min-h-dvh bg-[#F4F6F9] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="border-b border-[#E2E8F0] pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#92400E]">
            Gate D Visual Verification — Shared Design Token Preview (Not Native Runtime)
          </p>
          <h1 className="mt-1 text-xl font-semibold text-[#0B1324]">
            Mobile Role Experience Previews (Teacher, Student &amp; Guardian)
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Mirrors the exact React Native Expo Router layouts in <code>apps/mobile/app/</code> using shared{" "}
            <code>@edtech/design-tokens</code>. Native Android/iOS runtime screenshots require an AVD/physical device
            and macOS/EAS Build respectively.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-6">
          <PhoneFrame
            id="preview-teacher-mobile"
            roleLabel="Teacher"
            instituteName="[DEMO] Apex Science Academy"
            heading="Today"
            subtitle="Signed in as Meera Iyer · North Campus"
            cardGate="Gate F — Academic Schedule"
            cardTitle="No sessions scheduled today"
            cardBody="Daily timetable, staff work check-in, and physical/online class attendance registers activate in Gate F. Zero synthetic classes or fake counts are shown."
            tabs={["Today", "Classes", "Tasks", "Students", "More"]}
            activeTab="Today"
          />
          <PhoneFrame
            id="preview-student-mobile"
            roleLabel="Student"
            instituteName="[DEMO] Apex Science Academy"
            heading="Today"
            subtitle="Welcome, Aarav Das · Student Mode"
            cardGate="Gate F / G — Student Workspace"
            cardTitle="No upcoming classes yet"
            cardBody="Timetable, QR check-in, authorized LiveKit rooms, offline study notes, and published results activate in Gates F–H."
            tabs={["Today", "Classes", "Learn", "Results", "More"]}
            activeTab="Today"
          />
          <PhoneFrame
            id="preview-guardian-mobile"
            roleLabel="Guardian"
            instituteName="[DEMO] Apex Science Academy"
            heading="Guardian Home"
            subtitle="Verified family overview for Rajesh Das"
            extraBanner="Aarav Das (VERIFIED · Father)"
            cardGate="Gate F / G — Family Updates"
            cardTitle="Attendance, published results & fee receipts"
            cardBody="Only institute-verified linked children appear here. Guardians cannot start exams or join student live rooms."
            tabs={["Home", "Attendance", "Progress", "Fees", "More"]}
            activeTab="Home"
          />
        </div>
      </div>
    </main>
  );
}
