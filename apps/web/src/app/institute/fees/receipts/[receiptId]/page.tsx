"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface ReceiptPayload {
  id: string;
  receipt_number: string;
  payment_status: string;
  student_profile: string;
  issued_at: string;
  receipt_disclaimer: string;
  institute_snapshot: { name: string; branch_name: string; branch_code: string; city?: string };
  student_snapshot: { admission_number: string; full_name: string; email?: string };
  payment_snapshot: {
    amount: string;
    currency: string;
    payment_date: string;
    payment_method: string;
    reference_number: string;
    verification_label: string;
  };
  allocations_snapshot: Array<{
    installment_number: number;
    label: string;
    allocated_amount: string;
  }>;
  outstanding_after_payment: string;
}

export default function PrintableReceiptPage() {
  const params = useParams<{ receiptId: string }>();
  const { me } = useAuth();
  const [receipt, setReceipt] = useState<ReceiptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: ReceiptPayload }>(
          `/api/v1/institutes/current/finance/receipts/${params.receiptId}`,
        );
        if (active) setReceipt(res.data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Could not load fee receipt." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.receiptId]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute/fees" />
      </AppShell>
    );
  }

  return (
    <AppShell surface="institute">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link
          href="/institute/fees"
          className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A]"
        >
          ← Back to Fees &amp; Ledger
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
        >
          Print / Save PDF Receipt
        </button>
      </div>

      {error ? (
        <ErrorBanner message={error.message} />
      ) : loading || !receipt ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <article className="mx-auto max-w-2xl rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-8 shadow-xs print:border-0 print:shadow-none">
          <div className="flex items-start justify-between border-b-2 border-[#14171A] pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1B439B]">
                Fee Payment Receipt
              </p>
              <h1 className="mt-1 text-xl font-bold text-[#14171A]">
                {receipt.institute_snapshot.name}
              </h1>
              <p className="text-xs text-[#525866]">
                Branch: {receipt.institute_snapshot.branch_name} ({receipt.institute_snapshot.branch_code})
                {receipt.institute_snapshot.city ? ` · ${receipt.institute_snapshot.city}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-base font-bold text-[#14171A]">{receipt.receipt_number}</p>
              <p className="font-mono text-xs text-[#717680]">
                Issued: {new Date(receipt.issued_at).toLocaleDateString()}
              </p>
              <div className="mt-1">
                <StatusBadge label={receipt.payment_status} />
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 border-b border-[#E6E5E0] pb-5 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase text-[#717680]">Received From</p>
              <p className="mt-1 font-semibold text-[#14171A]">{receipt.student_snapshot.full_name}</p>
              <p className="font-mono text-xs text-[#525866]">
                Admission #: {receipt.student_snapshot.admission_number}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold uppercase text-[#717680]">Payment Details</p>
              <p className="mt-1 font-medium text-[#14171A]">
                {receipt.payment_snapshot.payment_method.replaceAll("_", " ")}
                {receipt.payment_snapshot.reference_number
                  ? ` · Ref: ${receipt.payment_snapshot.reference_number}`
                  : ""}
              </p>
              <p className="font-mono text-xs text-[#525866]">
                Payment Date: {receipt.payment_snapshot.payment_date}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[#92400E]">
                Manually Recorded (Not Gateway-Verified)
              </p>
            </div>
          </div>

          <div className="mt-5">
            <h2 className="mb-2 text-xs font-semibold uppercase text-[#525866]">
              Installment Allocation Breakdown
            </h2>
            <div className="overflow-x-auto ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FBFAF8] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2 text-right">Amount ({receipt.payment_snapshot.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {receipt.allocations_snapshot.map((a) => (
                    <tr key={`${a.installment_number}-${a.label}`}>
                      <td className="px-3 py-2 font-mono text-xs">{a.installment_number}</td>
                      <td className="px-3 py-2 text-[#14171A]">{a.label}</td>
                      <td className="px-3 py-2 text-right font-mono">{a.allocated_amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-5 space-y-2 border-t border-[#D8D7D1] pt-4 text-sm">
            <div className="flex justify-between">
              <span className="font-semibold text-[#14171A]">Total Amount Received</span>
              <span className="font-mono text-lg font-bold text-[#166534]">
                {receipt.payment_snapshot.currency} {receipt.payment_snapshot.amount}
              </span>
            </div>
            <div className="flex justify-between text-xs text-[#525866]">
              <span>Remaining Outstanding Balance After This Payment</span>
              <span className="font-mono font-semibold text-[#14171A]">
                {receipt.payment_snapshot.currency} {receipt.outstanding_after_payment}
              </span>
            </div>
          </div>

          <div className="mt-6 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3 text-center text-xs text-[#525866]">
            <p className="font-semibold text-[#14171A]">{receipt.receipt_disclaimer}</p>
            <p className="mt-0.5">
              Immutable system-generated record. Any subsequent reversal is posted separately without altering this receipt.
            </p>
          </div>
        </article>
      )}
    </AppShell>
  );
}
