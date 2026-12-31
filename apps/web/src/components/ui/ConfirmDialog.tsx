"use client";

import React from "react";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14171A]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E6E5E0] bg-white p-6 shadow-xl">
        <h2 id="confirm-dialog-title" className="text-[16px] font-bold text-[#14171A]">
          {title}
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[#525866]">{description}</p>
        {children ? <div className="mt-4">{children}</div> : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[#D8D7D1] bg-white px-4 py-2 text-[13.5px] font-medium text-[#14171A] transition-colors hover:bg-[#F6F6F4] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-[13.5px] font-semibold text-white transition-colors disabled:opacity-50 ${
              danger ? "bg-[#DC2626] hover:bg-[#B91C1C]" : "bg-[#1B439B] hover:bg-[#15357A]"
            }`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
