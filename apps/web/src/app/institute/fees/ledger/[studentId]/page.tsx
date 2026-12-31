"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface InstallmentRow {
  id: string;
  installment_number: number;
  label: string;
  due_date: string;
  amount_due: string;
  amount_paid: string;
  balance: string;
  status: string;
}

interface AgreementRow {
  id: string;
  agreement_number: string;
  student_name: string;
  admission_number: string;
  plan_name_snapshot: string;
  currency: string;
  gross_amount: string;
  approved_concession_amount: string;
  net_payable_amount: string;
  paid_amount: string;
  outstanding_balance: string;
  status: string;
  installments: InstallmentRow[];
}

interface PaymentRow {
  id: string;
  amount: string;
  currency: string;
  payment_date: string;
  payment_method: string;
  reference_number: string;
  status: string;
  receipt_id: string | null;
  receipt_number: string | null;
}

interface LedgerRow {
  id: string;
  agreement_number: string;
  entry_type: string;
  debit_amount: string;
  credit_amount: string;
  running_balance: string;
  currency: string;
  description: string;
  actor_email: string;
  created_at: string;
}

interface StudentLedgerPayload {
  summary: {
    currency: string;
    total_payable: string;
    total_paid: string;
    outstanding_balance: string;
    agreement_count: number;
  };
  agreements: AgreementRow[];
  payments: PaymentRow[];
  ledger: LedgerRow[];
}

export default function StudentFeeLedgerPage() {
  const params = useParams<{ studentId: string }>();
  const { me } = useAuth();
  const [data, setData] = useState<StudentLedgerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: StudentLedgerPayload }>(
          `/api/v1/institutes/current/finance/students/${params.studentId}/ledger`,
        );
        if (active) setData(res.data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load student ledger." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.studentId]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute/fees" />
      </AppShell>
    );
  }

  const studentLabel = data?.agreements[0]
    ? `${data.agreements[0].student_name} (${data.agreements[0].admission_number})`
    : "Student Fee Ledger";

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[
          { label: "Institute", href: "/institute" },
          { label: "Fees & Ledger", href: "/institute/fees" },
          { label: "Student Ledger" },
        ]}
        title={`Student Accounting Ledger — ${studentLabel}`}
        description="Append-only debit/credit journal reconciling fee agreements, concessions, manual offline payments, and reversals."
        action={
          <Link
            href={`/institute/students/${params.studentId}`}
            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
          >
            Student Profile
          </Link>
        }
      />

      {error ? (
        <ErrorBanner message={error.message} />
      ) : loading || !data ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <p className="text-xs text-[#717680]">Total Net Payable</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#14171A]">
                {data.summary.currency} {data.summary.total_payable}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <p className="text-xs text-[#717680]">Total Settled Payments</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#166534]">
                {data.summary.currency} {data.summary.total_paid}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <p className="text-xs text-[#717680]">Reconciled Outstanding Balance</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#92400E]">
                {data.summary.currency} {data.summary.outstanding_balance}
              </p>
            </div>
          </div>

          {/* Agreements & Installment Schedule */}
          {data.agreements.map((agr) => (
            <section key={agr.id} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#14171A]">
                    {agr.agreement_number} — {agr.plan_name_snapshot}
                  </h2>
                  <p className="text-xs text-[#717680]">
                    Gross: {agr.currency} {agr.gross_amount} · Concession: {agr.currency} {agr.approved_concession_amount} · Net:{" "}
                    {agr.currency} {agr.net_payable_amount}
                  </p>
                </div>
                <StatusBadge label={agr.status} />
              </div>

              <div className="overflow-x-auto ed-scrollbar">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                  <thead className="bg-[#FBFAF8] uppercase text-[#525866]">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Installment</th>
                      <th className="px-3 py-2">Due Date</th>
                      <th className="px-3 py-2 text-right">Due</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Balance</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {agr.installments.map((inst) => (
                      <tr key={inst.id}>
                        <td className="px-3 py-2 font-mono">{inst.installment_number}</td>
                        <td className="px-3 py-2 font-medium text-[#14171A]">{inst.label}</td>
                        <td className="px-3 py-2 font-mono text-[#525866]">{inst.due_date}</td>
                        <td className="px-3 py-2 text-right font-mono">{inst.amount_due}</td>
                        <td className="px-3 py-2 text-right font-mono text-[#166534]">{inst.amount_paid}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">{inst.balance}</td>
                        <td className="px-3 py-2"><StatusBadge label={inst.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}

          {/* Receipts */}
          {data.payments.length > 0 ? (
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Manual Payments &amp; Receipts</h2>
              <div className="flex flex-wrap gap-3">
                {data.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-4 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] px-4 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#14171A]">
                        {p.receipt_number} · {p.currency} {p.amount}
                      </p>
                      <p className="text-[#717680]">
                        {p.payment_date} · {p.payment_method.replaceAll("_", " ")} {p.reference_number ? `(${p.reference_number})` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge label={p.status} />
                      {p.receipt_id ? (
                        <Link
                          href={`/institute/fees/receipts/${p.receipt_id}`}
                          className="rounded-lg border border-[#1B439B] bg-white px-2.5 py-1 font-medium text-[#1B439B]"
                        >
                          Print Receipt
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Append-only Accounting Journal */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
            <div className="border-b border-[#E6E5E0] px-4 py-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Immutable Append-Only Accounting Journal</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-4 py-2.5">Entry Type</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Debit (INR)</th>
                    <th className="px-4 py-2.5 text-right">Credit (INR)</th>
                    <th className="px-4 py-2.5 text-right">Running Bal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {data.ledger.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-2.5 font-mono text-[#717680]">
                        {new Date(row.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5"><StatusBadge label={row.entry_type} variant="neutral" /></td>
                      <td className="px-4 py-2.5 text-[#14171A]">
                        <p>{row.description}</p>
                        <p className="text-[10px] text-[#717680]">Posted by {row.actor_email}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#991B1B]">
                        {Number(row.debit_amount) > 0 ? row.debit_amount : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#166534]">
                        {Number(row.credit_amount) > 0 ? row.credit_amount : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#14171A]">
                        {row.running_balance}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
