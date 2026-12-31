"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface FinanceOverview {
  currency: string;
  total_payable_fees: string;
  total_recorded_collections: string;
  outstanding_dues: string;
  approved_concessions: string;
  overdue_installment_count: number;
  overdue_amount: string;
  collections_by_method: Array<{ payment_method: string; total: string; count: number }>;
  collections_by_branch: Array<{ branch_code: string; branch_name: string; total: string; count: number }>;
}

interface FeePlanRow {
  id: string;
  code: string;
  name: string;
  course_name: string | null;
  currency: string;
  billing_cycle: string;
  total_amount: string;
  status: string;
  components: Array<{ id: string; component_type: string; label: string; amount: string }>;
}

interface AgreementRow {
  id: string;
  agreement_number: string;
  student_profile: string;
  student_name: string;
  admission_number: string;
  branch_code: string;
  plan_name_snapshot: string;
  currency: string;
  gross_amount: string;
  approved_concession_amount: string;
  net_payable_amount: string;
  paid_amount: string;
  outstanding_balance: string;
  status: string;
}

interface PaymentRow {
  id: string;
  agreement_number: string;
  student_profile: string;
  student_name: string;
  admission_number: string;
  amount: string;
  currency: string;
  payment_date: string;
  payment_method: string;
  reference_number: string;
  verification_label: string;
  status: string;
  receipt_id: string | null;
  receipt_number: string | null;
  recorded_by_email: string;
}

interface ConcessionRow {
  id: string;
  agreement_number: string;
  concession_type: string;
  requested_value: string;
  computed_amount: string;
  reason: string;
  approval_status: string;
  requested_by_email: string;
}

interface OptionItem {
  id: string;
  code?: string;
  name?: string;
  full_name?: string;
  admission_number?: string;
}

export default function FeesAndFinancePage() {
  const { me, hasPermission } = useAuth();
  const [tab, setTab] = useState<"overview" | "plans" | "payment" | "concessions">("overview");
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [plans, setPlans] = useState<FeePlanRow[]>([]);
  const [agreements, setAgreements] = useState<AgreementRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [concessions, setConcessions] = useState<ConcessionRow[]>([]);
  const [students, setStudents] = useState<OptionItem[]>([]);
  const [courses, setCourses] = useState<OptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Create Fee Plan form
  const [planCode, setPlanCode] = useState("");
  const [planName, setPlanName] = useState("");
  const [planCourseId, setPlanCourseId] = useState("");
  const [planCycle, setPlanCycle] = useState("CUSTOM_INSTALLMENTS");
  const [admAmt, setAdmAmt] = useState("5000.00");
  const [tuitionAmt, setTuitionAmt] = useState("45000.00");

  // Create Agreement form
  const [agrStudentId, setAgrStudentId] = useState("");
  const [agrPlanId, setAgrPlanId] = useState("");
  const [inst1Amt, setInst1Amt] = useState("25000.00");
  const [inst1Date, setInst1Date] = useState("2026-05-01");
  const [inst2Amt, setInst2Amt] = useState("25000.00");
  const [inst2Date, setInst2Date] = useState("2026-08-01");

  // Record Manual Payment form
  const [payAgreementId, setPayAgreementId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState("MANUAL_UPI_REF");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  // Reversal confirm state
  const [reversePayId, setReversePayId] = useState("");
  const [reverseReason, setReverseReason] = useState("");

  // Concession request state
  const [concAgrId, setConcAgrId] = useState("");
  const [concType, setConcType] = useState("FIXED");
  const [concValue, setConcValue] = useState("2000.00");
  const [concReason, setConcReason] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [ovRes, plRes, agRes, paRes, coRes, stRes, crRes] = await Promise.all([
        apiRequest<{ data: FinanceOverview }>("/api/v1/institutes/current/finance/overview"),
        apiRequest<{ data: FeePlanRow[] }>("/api/v1/institutes/current/finance/plans"),
        apiRequest<PaginatedResponse<AgreementRow>>("/api/v1/institutes/current/finance/agreements?page_size=50"),
        apiRequest<PaginatedResponse<PaymentRow>>("/api/v1/institutes/current/finance/payments?page_size=50"),
        apiRequest<{ data: ConcessionRow[] }>("/api/v1/institutes/current/finance/concessions"),
        apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/admissions/students?page_size=50").catch(
          () => ({ data: [] as OptionItem[] }),
        ),
        apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/courses").catch(() => ({
          data: [] as OptionItem[],
        })),
      ]);
      setOverview(ovRes.data);
      setPlans(plRes.data);
      setAgreements(agRes.data);
      setPayments(paRes.data);
      setConcessions(coRes.data);
      setStudents(stRes.data);
      setCourses(crRes.data);
      setAgrStudentId((p) => p || stRes.data[0]?.id || "");
      setAgrPlanId((p) => p || plRes.data[0]?.id || "");
      setPayAgreementId((p) => p || agRes.data[0]?.id || "");
      setConcAgrId((p) => p || agRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load finance ledger." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [ovRes, plRes, agRes, paRes, coRes, stRes, crRes] = await Promise.all([
          apiRequest<{ data: FinanceOverview }>("/api/v1/institutes/current/finance/overview"),
          apiRequest<{ data: FeePlanRow[] }>("/api/v1/institutes/current/finance/plans"),
          apiRequest<PaginatedResponse<AgreementRow>>("/api/v1/institutes/current/finance/agreements?page_size=50"),
          apiRequest<PaginatedResponse<PaymentRow>>("/api/v1/institutes/current/finance/payments?page_size=50"),
          apiRequest<{ data: ConcessionRow[] }>("/api/v1/institutes/current/finance/concessions"),
          apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/admissions/students?page_size=50").catch(
            () => ({ data: [] as OptionItem[] }),
          ),
          apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/courses").catch(() => ({
            data: [] as OptionItem[],
          })),
        ]);
        if (!active) return;
        setOverview(ovRes.data);
        setPlans(plRes.data);
        setAgreements(agRes.data);
        setPayments(paRes.data);
        setConcessions(coRes.data);
        setStudents(stRes.data);
        setCourses(crRes.data);
        setAgrStudentId((p) => p || stRes.data[0]?.id || "");
        setAgrPlanId((p) => p || plRes.data[0]?.id || "");
        setPayAgreementId((p) => p || agRes.data[0]?.id || "");
        setConcAgrId((p) => p || agRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load finance ledger." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const canManage = hasPermission("finance.manage");

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/finance/plans", {
        method: "POST",
        body: {
          code: planCode,
          name: planName,
          course_id: planCourseId || null,
          currency: "INR",
          billing_cycle: planCycle,
          components: [
            { component_type: "ADMISSION", label: "Admission Fee", amount: admAmt },
            { component_type: "TUITION", label: "Annual Tuition Fee", amount: tuitionAmt },
          ],
        },
      });
      setPlanCode("");
      setPlanName("");
      setNotice("Fee plan configured with exact INR decimal precision.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to create fee plan." });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const installments = [{ label: "Installment 1", due_date: inst1Date, amount_due: inst1Amt }];
      if (Number(inst2Amt) > 0) {
        installments.push({ label: "Installment 2", due_date: inst2Date, amount_due: inst2Amt });
      }
      await apiRequest("/api/v1/institutes/current/finance/agreements", {
        method: "POST",
        body: {
          student_profile_id: agrStudentId,
          fee_plan_id: agrPlanId || null,
          installments,
        },
      });
      setNotice("Student fee agreement created with immutable snapshot & ledger debit.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to assign agreement." });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const res = await apiRequest<{ data: { receipt: { receipt_number: string; id: string } } }>(
        "/api/v1/institutes/current/finance/payments",
        {
          method: "POST",
          body: {
            agreement_id: payAgreementId,
            amount: payAmount,
            payment_date: payDate,
            payment_method: payMethod,
            reference_number: payRef,
            idempotency_key: `web-pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            notes: payNotes,
          },
        },
      );
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      setNotice(`Manual payment settled & allocated. Immutable Receipt ${res.data.receipt.receipt_number} issued.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Payment recording failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleReversePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversePayId) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/finance/payments/${reversePayId}/reverse`, {
        method: "POST",
        body: {
          reason: reverseReason,
          idempotency_key: `web-rev-${reversePayId}-${Date.now()}`,
        },
      });
      setReversePayId("");
      setReverseReason("");
      setNotice("Compensating payment reversal posted. Original receipt preserved in audit trail.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Reversal failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestConcession = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest("/api/v1/institutes/current/finance/concessions", {
        method: "POST",
        body: {
          agreement_id: concAgrId,
          concession_type: concType,
          requested_value: concValue,
          reason: concReason,
        },
      });
      setConcReason("");
      setNotice("Concession request queued for authorized approval.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Concession request failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleReviewConcession = async (id: string, approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/finance/concessions/${id}/review`, {
        method: "POST",
        body: { approve, review_note: approve ? "Approved by authorized signatory." : "Declined." },
      });
      setNotice(`Concession ${approve ? "approved and credited to student ledger" : "rejected"}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Concession review failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Fees & Manual Ledger" }]}
        title="Manual Fee Management & Accounting Ledger"
        description="Transactional INR fee ledger with FIFO installment allocation, immutable non-GST receipts, and approval-gated reversals (no online gateway in MVP)."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Reconciled Finance KPI Strip */}
          {overview ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                <p className="text-xs font-medium text-[#717680]">Total Net Payable</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#14171A]">
                  {overview.currency} {overview.total_payable_fees}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                <p className="text-xs font-medium text-[#717680]">Recorded Collections</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#166534]">
                  {overview.currency} {overview.total_recorded_collections}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                <p className="text-xs font-medium text-[#717680]">Outstanding Dues</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#92400E]">
                  {overview.currency} {overview.outstanding_dues}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                <p className="text-xs font-medium text-[#717680]">Overdue ({overview.overdue_installment_count})</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#991B1B]">
                  {overview.currency} {overview.overdue_amount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                <p className="text-xs font-medium text-[#717680]">Approved Concessions</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#374151]">
                  {overview.currency} {overview.approved_concessions}
                </p>
              </div>
            </div>
          ) : null}

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-[#D8D7D1] pb-2" role="tablist">
            {(
              [
                ["overview", "Agreements & Payments"],
                ["plans", "Fee Plans & Structure"],
                ["payment", "Record Manual Payment"],
                ["concessions", "Concessions & Reversals"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === key
                    ? "bg-[#14171A] text-white"
                    : "border border-[#D8D7D1] bg-white text-[#374151] hover:border-[#1B439B]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "overview" ? (
            <div className="space-y-6">
              {overview && (overview.collections_by_branch.length > 0 || overview.collections_by_method.length > 0) ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                    <h2 className="mb-2 text-xs font-semibold uppercase text-[#525866]">Collections by Branch</h2>
                    <div className="space-y-1.5 text-xs">
                      {overview.collections_by_branch.map((b) => (
                        <div key={b.branch_code} className="flex justify-between">
                          <span className="text-[#14171A]">{b.branch_name} ({b.branch_code})</span>
                          <span className="font-mono font-semibold text-[#166534]">
                            INR {b.total} ({b.count})
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
                    <h2 className="mb-2 text-xs font-semibold uppercase text-[#525866]">Collections by Offline Method</h2>
                    <div className="space-y-1.5 text-xs">
                      {overview.collections_by_method.map((m) => (
                        <div key={m.payment_method} className="flex justify-between">
                          <span className="text-[#14171A]">{m.payment_method.replaceAll("_", " ")}</span>
                          <span className="font-mono font-semibold text-[#14171A]">
                            INR {m.total} ({m.count})
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              ) : null}

              <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
                <div className="border-b border-[#E6E5E0] px-4 py-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#14171A]">Student Fee Agreements ({agreements.length})</h2>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => setTab("payment")}
                      className="rounded bg-[#1B439B] px-3 py-1 text-xs font-medium text-white"
                    >
                      + Record Payment
                    </button>
                  ) : null}
                </div>
                {agreements.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No student fee agreements yet"
                      description="Assign a fee plan to a student in the Fee Plans & Structure tab."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                      <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                        <tr>
                          <th className="px-4 py-2.5">Agreement / Student</th>
                          <th className="px-4 py-2.5">Plan Snapshot</th>
                          <th className="px-4 py-2.5 text-right">Net Payable</th>
                          <th className="px-4 py-2.5 text-right">Paid</th>
                          <th className="px-4 py-2.5 text-right">Outstanding</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Ledger</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E5E0]">
                        {agreements.map((a) => (
                          <tr key={a.id}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#14171A]">{a.student_name}</p>
                              <p className="font-mono text-[#717680]">
                                {a.agreement_number} · {a.admission_number}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-[#374151]">{a.plan_name_snapshot}</td>
                            <td className="px-4 py-3 text-right font-mono">{a.net_payable_amount}</td>
                            <td className="px-4 py-3 text-right font-mono text-[#166534]">{a.paid_amount}</td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-[#92400E]">
                              {a.outstanding_balance}
                            </td>
                            <td className="px-4 py-3"><StatusBadge label={a.status} /></td>
                            <td className="px-4 py-3 text-right">
                              <Link
                                href={`/institute/fees/ledger/${a.student_profile}`}
                                className="font-medium text-[#1B439B] hover:underline"
                              >
                                Open Ledger →
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
                <div className="border-b border-[#E6E5E0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#14171A]">Settled &amp; Reversed Payments ({payments.length})</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                    <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                      <tr>
                        <th className="px-4 py-2.5">Receipt / Date</th>
                        <th className="px-4 py-2.5">Student</th>
                        <th className="px-4 py-2.5">Method &amp; Ref (Offline)</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E5E0]">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3">
                            <p className="font-mono font-medium text-[#14171A]">{p.receipt_number || "—"}</p>
                            <p className="font-mono text-[#717680]">{p.payment_date}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#14171A]">{p.student_name}</p>
                            <p className="font-mono text-[#717680]">{p.admission_number}</p>
                          </td>
                          <td className="px-4 py-3 text-[#374151]">
                            <p>{p.payment_method.replaceAll("_", " ")} {p.reference_number ? `· ${p.reference_number}` : ""}</p>
                            <p className="text-xs text-[#717680]">Manually Recorded (Not Gateway-Verified)</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[#14171A]">
                            {p.currency} {p.amount}
                          </td>
                          <td className="px-4 py-3"><StatusBadge label={p.status} /></td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-2">
                              {p.receipt_id ? (
                                <Link
                                  href={`/institute/fees/receipts/${p.receipt_id}`}
                                  className="rounded-lg border border-[#D8D7D1] bg-white px-2 py-1 text-[11px] font-medium text-[#1B439B] hover:border-[#1B439B]"
                                >
                                  Receipt
                                </Link>
                              ) : null}
                              {p.status === "SETTLED" && hasPermission("finance.payment.reverse") ? (
                                <button
                                  type="button"
                                  onClick={() => setReversePayId(p.id)}
                                  className="rounded-lg border border-[#FECACA] bg-white px-2 py-1 text-[11px] font-medium text-[#991B1B]"
                                >
                                  Reverse
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {reversePayId ? (
                <form
                  onSubmit={handleReversePayment}
                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 space-y-3"
                >
                  <h3 className="text-sm font-semibold text-[#991B1B]">
                    Confirm Approval-Gated Payment Reversal
                  </h3>
                  <p className="text-xs text-[#991B1B]">
                    Original payment and receipt remain immutable. A compensating ledger debit will restore the student&apos;s
                    outstanding balance and prevent duplicate reversals.
                  </p>
                  <input
                    required
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder="Mandatory audit reason (e.g., Cheque dishonoured by clearing bank)"
                    className="w-full rounded-lg border border-[#FCA5A5] bg-white px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded bg-[#991B1B] px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      Post Compensating Reversal
                    </button>
                    <button
                      type="button"
                      onClick={() => setReversePayId("")}
                      className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs text-[#374151]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : null}

          {tab === "plans" ? (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                {plans.length === 0 ? (
                  <EmptyState title="No fee plans configured" description="Create a structured course fee plan on the right." />
                ) : (
                  plans.map((pl) => (
                    <section key={pl.id} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <h2 className="text-base font-semibold text-[#14171A]">
                            {pl.name} <span className="font-mono text-xs text-[#717680]">({pl.code})</span>
                          </h2>
                          <p className="text-xs text-[#717680]">
                            {pl.course_name || "Institute General"} · {pl.billing_cycle.replaceAll("_", " ")}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-lg font-semibold text-[#1B439B]">
                            {pl.currency} {pl.total_amount}
                          </p>
                          <StatusBadge label={pl.status} />
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2 border-t border-[#E6E5E0] pt-3">
                        {pl.components.map((c) => (
                          <div key={c.id} className="flex justify-between rounded bg-[#FBFAF8] px-3 py-1.5 text-xs">
                            <span className="text-[#374151]">{c.label}</span>
                            <span className="font-mono font-medium text-[#14171A]">{pl.currency} {c.amount}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))
                )}
              </div>

              {canManage ? (
                <div className="space-y-4">
                  <form onSubmit={handleCreatePlan} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                    <h2 className="text-sm font-semibold text-[#14171A]">Create Fee Plan</h2>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        required
                        value={planCode}
                        onChange={(e) => setPlanCode(e.target.value)}
                        placeholder="PLAN-NEET-26"
                        aria-label="Plan code"
                        className="rounded-lg border border-[#D8D7D1] px-2.5 py-2 text-xs"
                      />
                      <select
                        value={planCycle}
                        onChange={(e) => setPlanCycle(e.target.value)}
                        aria-label="Billing cycle"
                        className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                      >
                        <option value="CUSTOM_INSTALLMENTS">Custom Installments</option>
                        <option value="MONTHLY">Monthly</option>
                        <option value="ONE_TIME">One-Time</option>
                      </select>
                    </div>
                    <input
                      required
                      value={planName}
                      onChange={(e) => setPlanName(e.target.value)}
                      placeholder="NEET 2026 Annual Fee Plan"
                      aria-label="Plan name"
                      className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                    />
                    <select
                      value={planCourseId}
                      onChange={(e) => setPlanCourseId(e.target.value)}
                      aria-label="Course"
                      className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                    >
                      <option value="">All / General Course</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                      ))}
                    </select>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] text-[#525866]">Admission (INR)</label>
                        <input
                          required
                          value={admAmt}
                          onChange={(e) => setAdmAmt(e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#525866]">Tuition (INR)</label>
                        <input
                          required
                          value={tuitionAmt}
                          onChange={(e) => setTuitionAmt(e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
                    >
                      Save Fee Plan
                    </button>
                  </form>

                  <form onSubmit={handleCreateAgreement} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                    <h2 className="text-sm font-semibold text-[#14171A]">Assign Student Fee Agreement</h2>
                    <select
                      value={agrStudentId}
                      onChange={(e) => setAgrStudentId(e.target.value)}
                      aria-label="Student"
                      className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                    >
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>{s.full_name} ({s.admission_number})</option>
                      ))}
                    </select>
                    <select
                      value={agrPlanId}
                      onChange={(e) => setAgrPlanId(e.target.value)}
                      aria-label="Fee plan"
                      className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                    >
                      {plans.map((pl) => (
                        <option key={pl.id} value={pl.id}>{pl.name} ({pl.currency} {pl.total_amount})</option>
                      ))}
                    </select>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        value={inst1Amt}
                        onChange={(e) => setInst1Amt(e.target.value)}
                        placeholder="Inst 1 Amt"
                        className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-xs"
                      />
                      <input
                        type="date"
                        value={inst1Date}
                        onChange={(e) => setInst1Date(e.target.value)}
                        className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                      />
                      <input
                        value={inst2Amt}
                        onChange={(e) => setInst2Amt(e.target.value)}
                        placeholder="Inst 2 Amt"
                        className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-xs"
                      />
                      <input
                        type="date"
                        value={inst2Date}
                        onChange={(e) => setInst2Date(e.target.value)}
                        className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !agrStudentId}
                      className="w-full rounded-lg border border-[#1B439B] bg-white px-4 py-2 text-sm font-medium text-[#1B439B]"
                    >
                      Create Agreement
                    </button>
                  </form>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === "payment" ? (
            <div className="mx-auto max-w-2xl rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[#14171A]">Record Offline Manual Fee Payment</h2>
                <p className="mt-0.5 text-xs text-[#717680]">
                  All payments are recorded as <strong>Manually Recorded (Not Gateway-Verified)</strong>, allocated FIFO
                  against pending installments, reject unsupported overpayments, and issue an immutable receipt number.
                </p>
              </div>
              <form onSubmit={handleRecordPayment} className="space-y-4">
                <div>
                  <label htmlFor="pay-agr" className="block text-xs font-medium text-[#525866]">Student Fee Agreement *</label>
                  <select
                    id="pay-agr"
                    value={payAgreementId}
                    onChange={(e) => setPayAgreementId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                  >
                    {agreements.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.student_name} ({a.agreement_number}) — Balance: INR {a.outstanding_balance}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pay-amt" className="block text-xs font-medium text-[#525866]">Amount (INR) *</label>
                    <input
                      id="pay-amt"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="10000.00"
                      className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-date" className="block text-xs font-medium text-[#525866]">Payment Date *</label>
                    <input
                      id="pay-date"
                      type="date"
                      required
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pay-method" className="block text-xs font-medium text-[#525866]">Offline Payment Method *</label>
                    <select
                      id="pay-method"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                    >
                      <option value="CASH">Cash</option>
                      <option value="MANUAL_UPI_REF">UPI Reference (Manually Recorded)</option>
                      <option value="BANK_TRANSFER_REF">Bank Transfer Ref (Manually Recorded)</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="OTHER_OFFLINE">Other Offline Method</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pay-ref" className="block text-xs font-medium text-[#525866]">Reference / Cheque / UTR #</label>
                    <input
                      id="pay-ref"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="UTR-99104218"
                      className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="pay-notes" className="block text-xs font-medium text-[#525866]">Accounting Notes</label>
                  <input
                    id="pay-notes"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Part payment received at front desk"
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !payAgreementId || !canManage}
                  className="w-full rounded-lg bg-[#1B439B] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
                >
                  {busy ? "Settling Payment & Generating Receipt..." : "Record Manual Payment & Issue Receipt"}
                </button>
              </form>
            </div>
          ) : null}

          {tab === "concessions" ? (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
                <div className="border-b border-[#E6E5E0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#14171A]">Fee Concession Queue ({concessions.length})</h2>
                </div>
                {concessions.length === 0 ? (
                  <p className="p-6 text-xs text-[#717680]">No concession requests submitted yet.</p>
                ) : (
                  <div className="overflow-x-auto ed-scrollbar">
                    <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                      <thead className="bg-[#FBFAF8] uppercase text-[#525866]">
                        <tr>
                          <th className="px-4 py-2">Agreement</th>
                          <th className="px-4 py-2">Concession</th>
                          <th className="px-4 py-2">Reason</th>
                          <th className="px-4 py-2">Status</th>
                          <th className="px-4 py-2 text-right">Approval</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E5E0]">
                        {concessions.map((c) => (
                          <tr key={c.id}>
                            <td className="px-4 py-3 font-mono text-[#14171A]">{c.agreement_number}</td>
                            <td className="px-4 py-3 font-mono">
                              INR {c.computed_amount} ({c.concession_type})
                            </td>
                            <td className="px-4 py-3 text-[#525866]">{c.reason}</td>
                            <td className="px-4 py-3"><StatusBadge label={c.approval_status} /></td>
                            <td className="px-4 py-3 text-right">
                              {c.approval_status === "PENDING" && hasPermission("finance.concession.approve") ? (
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleReviewConcession(c.id, true)}
                                    className="rounded bg-[#1B439B] px-2 py-1 text-[11px] font-medium text-white"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleReviewConcession(c.id, false)}
                                    className="rounded-lg border border-[#FECACA] px-2 py-1 text-[11px] font-medium text-[#991B1B]"
                                  >
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[#717680]">Recorded</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {canManage ? (
                <form onSubmit={handleRequestConcession} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#14171A]">Request Fee Concession</h2>
                  <select
                    value={concAgrId}
                    onChange={(e) => setConcAgrId(e.target.value)}
                    className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                  >
                    {agreements.map((a) => (
                      <option key={a.id} value={a.id}>{a.student_name} ({a.agreement_number})</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <select
                      value={concType}
                      onChange={(e) => setConcType(e.target.value)}
                      className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="FIXED">Fixed INR</option>
                      <option value="PERCENTAGE">Percentage %</option>
                    </select>
                    <input
                      required
                      value={concValue}
                      onChange={(e) => setConcValue(e.target.value)}
                      className="rounded-lg border border-[#D8D7D1] px-2.5 py-2 font-mono text-xs"
                    />
                  </div>
                  <input
                    required
                    value={concReason}
                    onChange={(e) => setConcReason(e.target.value)}
                    placeholder="Merit scholarship / sibling discount"
                    className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy || !concAgrId}
                    className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white"
                  >
                    Submit for Approval
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
