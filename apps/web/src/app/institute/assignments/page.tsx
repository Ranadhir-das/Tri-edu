"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface AssignmentRow {
  id: string;
  title: string;
  chapter: string;
  subject_name: string;
  batch_name: string;
  due_at: string;
  max_marks: string | null;
  late_policy: string;
  status: string;
  submission_count: number;
  graded_count: number;
}

interface SubjectOpt {
  id: string;
  code: string;
  name: string;
}
interface BatchOpt {
  id: string;
  code: string;
  name: string;
}

export default function AssignmentsListPage() {
  const { me, hasPermission } = useAuth();
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectOpt[]>([]);
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState("");
  const [chapter, setChapter] = useState("");
  const [instructions, setInstructions] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [maxMarks, setMaxMarks] = useState("20.00");
  const [dueDate, setDueDate] = useState("");
  const [latePolicy, setLatePolicy] = useState("ALLOW_FLAGGED");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [hwRes, subRes, batRes] = await Promise.all([
        apiRequest<{ data: AssignmentRow[] }>("/api/v1/institutes/current/assignments"),
        apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
          () => ({ data: [] as SubjectOpt[] }),
        ),
        apiRequest<PaginatedResponse<BatchOpt>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
          () => ({ data: [] as BatchOpt[] }),
        ),
      ]);
      setAssignments(hwRes.data);
      setSubjects(subRes.data);
      setBatches(batRes.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load assignments." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const defaultDue = new Date(Date.now() + 4 * 86400_000).toISOString().slice(0, 16);
    void (async () => {
      try {
        const [hwRes, subRes, batRes] = await Promise.all([
          apiRequest<{ data: AssignmentRow[] }>("/api/v1/institutes/current/assignments"),
          apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
            () => ({ data: [] as SubjectOpt[] }),
          ),
          apiRequest<PaginatedResponse<BatchOpt>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
            () => ({ data: [] as BatchOpt[] }),
          ),
        ]);
        if (!active) return;
        setAssignments(hwRes.data);
        setSubjects(subRes.data);
        setBatches(batRes.data);
        if (subRes.data[0]) setSubjectId(subRes.data[0].id);
        if (batRes.data[0]) setBatchId(batRes.data[0].id);
        setDueDate(defaultDue);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load assignments." },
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

  const surface =
    me?.active_membership?.role_category === "TEACHER" ||
    me?.active_membership?.role_category === "TEACHING_ASSISTANT"
      ? "teacher"
      : "institute";

  if (error?.status === 403) {
    return (
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/assignments", {
        method: "POST",
        body: {
          title,
          chapter,
          instructions,
          subject_id: subjectId,
          batch_id: batchId,
          max_marks: maxMarks,
          due_at: new Date(dueDate).toISOString(),
          late_policy: latePolicy,
          publish_now: true,
        },
      });
      setTitle("");
      setChapter("");
      setInstructions("");
      setShowCreate(false);
      setNotice("Assignment created and published to the target batch.");
      await load();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Could not create assignment." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Learning", href: "/institute/learning" }, { label: "Homework & Assignments" }]}
        title="Homework & Assignments"
        description="Assign scoped homework to authorized batches, inspect submission versions, grade with exact Decimal precision, and publish controlled feedback."
        action={
          hasPermission("lms.content.manage") ? (
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
            >
              {showCreate ? "Close Form" : "+ New Assignment"}
            </button>
          ) : null
        }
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

      {showCreate ? (
        <form onSubmit={handleCreate} className="mb-6 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#14171A]">Create &amp; Publish Homework Assignment</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151]">Assignment Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. HW-03: Moment of Inertia Derivations"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Maximum Marks</label>
              <input
                required
                type="number"
                step="0.5"
                min="1"
                value={maxMarks}
                onChange={(e) => setMaxMarks(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Subject</label>
              <select
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Target Batch</label>
              <select
                required
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Due Date &amp; Time</label>
              <input
                required
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Chapter</label>
              <input
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Chapter 7"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Late Submission Policy</label>
              <select
                value={latePolicy}
                onChange={(e) => setLatePolicy(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="ALLOW_FLAGGED">Allow Late (Flagged)</option>
                <option value="REJECT">Reject After Deadline</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-[#374151]">Instructions</label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="State grading rubric and submission format expectations..."
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
          >
            Publish Assignment
          </button>
        </form>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : assignments.length === 0 ? (
        <EmptyState
          title="No homework assignments yet"
          description="Create an assignment for your batch to begin tracking submissions and grading."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
          <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
            <thead className="bg-[#FBFAF8] text-xs uppercase text-[#525866]">
              <tr>
                <th className="px-4 py-2.5">Assignment</th>
                <th className="px-4 py-2.5">Batch &amp; Subject</th>
                <th className="px-4 py-2.5">Due Date</th>
                <th className="px-4 py-2.5 text-right">Max Marks</th>
                <th className="px-4 py-2.5 text-right">Submissions</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E5E0]">
              {assignments.map((a) => (
                <tr key={a.id} className="hover:bg-[#FBFAF8]">
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#14171A]">{a.title}</p>
                    <p className="text-xs text-[#717680]">{a.chapter || a.late_policy}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-medium text-[#14171A]">{a.batch_name}</p>
                    <p className="text-[#717680]">{a.subject_name}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[#525866]">
                    {new Date(a.due_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">{a.max_marks || "Unscored"}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {a.submission_count} ({a.graded_count} graded)
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={a.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/institute/assignments/${a.id}`}
                      className="rounded-lg bg-[#14171A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1F2937]"
                    >
                      Grade Queue →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
