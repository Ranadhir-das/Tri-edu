"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface NoticeRow {
  id: string;
  title: string;
  body: string;
  category: string;
  audience_type: string;
  target_branch_code: string | null;
  target_batch_name: string | null;
  status: string;
  published_at: string | null;
  created_by_email: string;
  created_at: string;
}

interface InboxItem {
  id: string;
  category: string;
  title: string;
  body: string;
  push_safe_preview: string;
  is_read: boolean;
  created_at: string;
}

interface OutboxRow {
  id: string;
  event_type: string;
  category: string;
  in_app_title: string;
  push_safe_body: string;
  status: string;
  attempt_count: number;
  created_at: string;
}

interface OptionItem {
  id: string;
  code: string;
  name: string;
}

export default function NoticesAndNotificationsPage() {
  const { me, hasPermission } = useAuth();
  const isTeacher =
    me?.active_membership?.role_category === "TEACHER" ||
    me?.active_membership?.role_category === "TEACHING_ASSISTANT";
  const surface = isTeacher ? "teacher" : "institute";
  const canManage = hasPermission("notifications.manage");

  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const [branches, setBranches] = useState<OptionItem[]>([]);
  const [batches, setBatches] = useState<OptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [banner, setBanner] = useState("");
  const [busy, setBusy] = useState(false);

  // Composer
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [audience, setAudience] = useState("INSTITUTE_ALL");
  const [branchId, setBranchId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [publishNow, setPublishNow] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const inboxRes = await apiRequest<{ data: { unread_count: number; notifications: InboxItem[] } }>(
        "/api/v1/institutes/current/notices/inbox",
      );
      setInbox(inboxRes.data.notifications);
      setUnreadCount(inboxRes.data.unread_count);

      if (canManage) {
        const [nRes, obRes, brRes, baRes] = await Promise.all([
          apiRequest<PaginatedResponse<NoticeRow>>("/api/v1/institutes/current/notices?page_size=50"),
          apiRequest<{ data: OutboxRow[] }>("/api/v1/institutes/current/notices/outbox"),
          apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/branches?page_size=50"),
          apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
            () => ({ data: [] as OptionItem[] }),
          ),
        ]);
        setNotices(nRes.data);
        setOutbox(obRes.data);
        setBranches(brRes.data);
        setBatches(baRes.data);
        setBranchId((p) => p || brRes.data[0]?.id || "");
        setBatchId((p) => p || baRes.data[0]?.id || "");
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load notices." },
      );
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const inboxRes = await apiRequest<{ data: { unread_count: number; notifications: InboxItem[] } }>(
          "/api/v1/institutes/current/notices/inbox",
        );
        if (!active) return;
        setInbox(inboxRes.data.notifications);
        setUnreadCount(inboxRes.data.unread_count);

        if (canManage) {
          const [nRes, obRes, brRes, baRes] = await Promise.all([
            apiRequest<PaginatedResponse<NoticeRow>>("/api/v1/institutes/current/notices?page_size=50"),
            apiRequest<{ data: OutboxRow[] }>("/api/v1/institutes/current/notices/outbox"),
            apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/branches?page_size=50"),
            apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
              () => ({ data: [] as OptionItem[] }),
            ),
          ]);
          if (!active) return;
          setNotices(nRes.data);
          setOutbox(obRes.data);
          setBranches(brRes.data);
          setBatches(baRes.data);
          setBranchId((p) => p || brRes.data[0]?.id || "");
          setBatchId((p) => p || baRes.data[0]?.id || "");
        }
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load notices." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [canManage]);

  if (error?.status === 403) {
    return (
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref={isTeacher ? "/teacher" : "/institute"} />
      </AppShell>
    );
  }

  const handleCreateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setBanner("");
    try {
      await apiRequest("/api/v1/institutes/current/notices", {
        method: "POST",
        body: {
          title,
          body,
          category,
          audience_type: audience,
          target_branch_id: audience === "BRANCH" ? branchId : null,
          target_batch_id: audience === "BATCH" ? batchId : null,
          publish_now: publishNow,
        },
      });
      setTitle("");
      setBody("");
      setBanner(
        publishNow
          ? "Notice published and enqueued into the database transactional outbox."
          : "Notice saved as draft.",
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to save notice." });
    } finally {
      setBusy(false);
    }
  };

  const handleNoticeAction = async (id: string, action: "publish" | "archive") => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/notices/${id}/${action}`, { method: "POST" });
      setBanner(`Notice ${action === "publish" ? "published" : "archived"}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Action failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleProcessOutbox = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: { processed: number; delivered_notifications: number } }>(
        "/api/v1/institutes/current/notices/outbox",
        { method: "POST" },
      );
      setBanner(
        `Outbox processed: ${res.data.processed} event(s), ${res.data.delivered_notifications} scoped inbox delivery(ies).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Outbox dispatch failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkRead = async (notificationId: string) => {
    try {
      await apiRequest(`/api/v1/institutes/current/notices/inbox/${notificationId}/read`, { method: "POST" });
      await load();
    } catch {
      // ignore transient error
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: isTeacher ? "Teacher" : "Institute", href: isTeacher ? "/teacher" : "/institute" },
          { label: "Notices & Notifications" },
        ]}
        title="Scoped Notices & Transactional Notification Inbox"
        description="Audience-validated institute announcements backed by a PostgreSQL transactional outbox with automatic lock-screen PII/fee redaction."
        action={
          canManage ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleProcessOutbox}
              className="rounded-lg border border-[#1B439B] bg-white px-3.5 py-2 text-xs font-medium text-[#1B439B] hover:bg-[#EEF3FF]"
            >
              Process Pending Outbox
            </button>
          ) : null
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={load} />
        </div>
      ) : null}
      {banner ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {banner}
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Personal Notification Inbox */}
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#14171A]">
                  Your Notification Inbox ({unreadCount} unread)
                </h2>
              </div>
              {inbox.length === 0 ? (
                <EmptyState
                  title="Inbox is clear"
                  description="Admissions, schedule updates, absence alerts, and published notices targeted to your role appear here."
                />
              ) : (
                <div className="divide-y divide-[#E6E5E0]">
                  {inbox.map((n) => (
                    <div key={n.id} className="flex items-start justify-between gap-3 py-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className={`text-sm ${n.is_read ? "text-[#374151]" : "font-semibold text-[#14171A]"}`}>
                            {n.title}
                          </p>
                          <StatusBadge label={n.category} variant="neutral" />
                        </div>
                        <p className="mt-1 text-xs text-[#525866]">{n.body}</p>
                        <p className="mt-1 font-mono text-xs text-[#717680]">
                          Push-safe preview: &quot;{n.push_safe_preview}&quot;
                        </p>
                      </div>
                      {!n.is_read ? (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className="shrink-0 rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#1B439B]"
                        >
                          Mark Read
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#9CA3AF]">Read</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Published & Draft Notices */}
            {canManage ? (
              <>
                <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
                  <div className="border-b border-[#E6E5E0] px-4 py-3">
                    <h2 className="text-sm font-semibold text-[#14171A]">Institute Notices ({notices.length})</h2>
                  </div>
                  <div className="overflow-x-auto ed-scrollbar">
                    <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                      <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                        <tr>
                          <th className="px-4 py-2.5">Notice</th>
                          <th className="px-4 py-2.5">Audience</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E5E0]">
                        {notices.map((n) => (
                          <tr key={n.id}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#14171A]">{n.title}</p>
                              <p className="text-[#717680] line-clamp-1">{n.body}</p>
                            </td>
                            <td className="px-4 py-3 text-[#374151]">
                              {n.audience_type.replaceAll("_", " ")}
                              {n.target_branch_code ? ` (${n.target_branch_code})` : ""}
                              {n.target_batch_name ? ` (${n.target_batch_name})` : ""}
                            </td>
                            <td className="px-4 py-3"><StatusBadge label={n.status} /></td>
                            <td className="px-4 py-3 text-right">
                              {n.status === "DRAFT" ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleNoticeAction(n.id, "publish")}
                                  className="rounded bg-[#1B439B] px-2.5 py-1 text-[11px] font-medium text-white"
                                >
                                  Publish
                                </button>
                              ) : n.status === "PUBLISHED" ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleNoticeAction(n.id, "archive")}
                                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-[11px] text-[#525866]"
                                >
                                  Archive
                                </button>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#14171A]">
                    Transactional Outbox Delivery Audit ({outbox.length})
                  </h2>
                  <p className="text-xs text-[#717680]">
                    Database-backed outbox verified locally. Distributed Valkey/Celery worker dispatch activates when broker
                    infrastructure is enabled.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                      <thead className="bg-[#FBFAF8] text-[#525866]">
                        <tr>
                          <th className="px-3 py-2">Event Type</th>
                          <th className="px-3 py-2">Push-Safe Redacted Body</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E5E0]">
                        {outbox.slice(0, 10).map((o) => (
                          <tr key={o.id}>
                            <td className="px-3 py-2 font-mono text-[#14171A]">{o.event_type}</td>
                            <td className="px-3 py-2 text-[#525866]">{o.push_safe_body}</td>
                            <td className="px-3 py-2"><StatusBadge label={o.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}
          </div>

          {canManage ? (
            <form onSubmit={handleCreateNotice} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Compose Scoped Notice</h2>
              <div>
                <label htmlFor="nt-title" className="block text-xs font-medium text-[#525866]">Title *</label>
                <input
                  id="nt-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mock Test Orientation Schedule"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label="Notice category"
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                >
                  <option value="GENERAL">General</option>
                  <option value="ACADEMIC">Academic</option>
                  <option value="ATTENDANCE">Attendance</option>
                  <option value="FINANCE">Finance</option>
                </select>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  aria-label="Target audience"
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                >
                  <option value="INSTITUTE_ALL">All Institute Members</option>
                  <option value="BRANCH">Specific Branch</option>
                  <option value="BATCH">Specific Batch</option>
                  <option value="TEACHERS">Teachers Only</option>
                  <option value="STUDENTS">Students Only</option>
                  <option value="GUARDIANS">Verified Guardians</option>
                  <option value="FINANCE_RECIPIENTS">Finance Recipients</option>
                </select>
              </div>
              {audience === "BRANCH" ? (
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              ) : null}
              {audience === "BATCH" ? (
                <select
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              ) : null}
              <div>
                <label htmlFor="nt-body" className="block text-xs font-medium text-[#525866]">Message Body *</label>
                <textarea
                  id="nt-body"
                  required
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write announcement details..."
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#374151]">
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                />
                Publish immediately to scoped recipients
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
              >
                {busy ? "Submitting..." : publishNow ? "Publish Notice" : "Save Draft"}
              </button>
            </form>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
