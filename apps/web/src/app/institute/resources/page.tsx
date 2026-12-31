"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, apiUploadMultipart, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface FileAssetRow {
  id: string;
  original_filename: string;
  detected_content_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  purpose: string;
  upload_status: string;
  scan_status: string;
  scan_detail: string;
  is_downloadable: boolean;
  is_dev_fixture: boolean;
  created_at: string;
}

interface ResourceVersionRow {
  id: string;
  version_number: number;
  change_notes: string;
  file_asset: string | null;
  file_filename: string | null;
  created_at: string;
}

interface ResourceRow {
  id: string;
  title: string;
  description: string;
  chapter: string;
  topic: string;
  resource_type: string;
  subject_name: string;
  course_name: string | null;
  status: string;
  current_version_number: number;
  allow_offline_download: boolean;
  offline_ttl_days: number;
  external_url: string;
  current_file_summary: FileAssetRow | null;
  audiences: Array<{ scope_type: string; batch_name?: string | null; course_name?: string | null }>;
  versions: ResourceVersionRow[];
  published_at: string | null;
}

interface StorageSummary {
  used_bytes: number;
  quota_bytes: number;
  used_pct: number;
  file_count: number;
  quarantined_count: number;
  rejected_count: number;
  storage_backend: string;
  scanner_backend: string;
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
  branch: string;
  course: string;
}

export default function ResourceLibraryPage() {
  const { me, hasPermission } = useAuth();
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [files, setFiles] = useState<FileAssetRow[]>([]);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [subjects, setSubjects] = useState<SubjectOpt[]>([]);
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [search, setSearch] = useState("");
  const [selectedResource, setSelectedResource] = useState<ResourceRow | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lastUploadedFileId, setLastUploadedFileId] = useState("");

  // Create resource state
  const [title, setTitle] = useState("");
  const [chapter, setChapter] = useState("");
  const [description, setDescription] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [resourceType, setResourceType] = useState("NOTE");
  const [fileAssetId, setFileAssetId] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [allowOffline, setAllowOffline] = useState(true);

  const [reviewReason, setReviewReason] = useState("Verified clean instructional document.");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [resR, filesR, stR, subR, batR] = await Promise.all([
        apiRequest<{ data: ResourceRow[] }>("/api/v1/institutes/current/content/resources"),
        apiRequest<{ data: FileAssetRow[] }>("/api/v1/institutes/current/content/files").catch(() => ({
          data: [] as FileAssetRow[],
        })),
        apiRequest<{ data: StorageSummary }>("/api/v1/institutes/current/content/storage-usage").catch(() => null),
        apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
          () => ({ data: [] as SubjectOpt[] }),
        ),
        apiRequest<PaginatedResponse<BatchOpt>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
          () => ({ data: [] as BatchOpt[] }),
        ),
      ]);
      setResources(resR.data);
      setFiles(filesR.data);
      if (stR) setStorage(stR.data);
      setSubjects(subR.data);
      setBatches(batR.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Could not load resource library." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [resR, filesR, stR, subR, batR] = await Promise.all([
          apiRequest<{ data: ResourceRow[] }>("/api/v1/institutes/current/content/resources"),
          apiRequest<{ data: FileAssetRow[] }>("/api/v1/institutes/current/content/files").catch(() => ({
            data: [] as FileAssetRow[],
          })),
          apiRequest<{ data: StorageSummary }>("/api/v1/institutes/current/content/storage-usage").catch(() => null),
          apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
            () => ({ data: [] as SubjectOpt[] }),
          ),
          apiRequest<PaginatedResponse<BatchOpt>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
            () => ({ data: [] as BatchOpt[] }),
          ),
        ]);
        if (!active) return;
        setResources(resR.data);
        setFiles(filesR.data);
        if (stR) setStorage(stR.data);
        setSubjects(subR.data);
        setBatches(batR.data);
        if (subR.data[0]) setSubjectId(subR.data[0].id);
        if (batR.data[0]) setBatchId(batR.data[0].id);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Could not load resource library." },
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

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    setError(null);
    setNotice("");
    try {
      const intentRes = await apiRequest<{
        data: { intent: { id: string }; upload_token: string; upload_endpoint: string };
      }>(
        "/api/v1/institutes/current/content/upload-intents",
        {
          method: "POST",
          body: {
            filename: uploadFile.name,
            content_type: uploadFile.type || "application/pdf",
            size_bytes: uploadFile.size,
            purpose: "RESOURCE",
          },
        },
      );
      const fd = new FormData();
      fd.append("upload_token", intentRes.data.upload_token);
      fd.append("file", uploadFile);
      const upRes = await apiUploadMultipart<{ data: FileAssetRow }>(
        intentRes.data.upload_endpoint,
        fd,
      );
      setLastUploadedFileId(upRes.data.id);
      setFileAssetId(upRes.data.id);
      setNotice(
        `File '${upRes.data.original_filename}' uploaded. Validation verdict: ${upRes.data.scan_status}. ${upRes.data.scan_detail}`,
      );
      setUploadFile(null);
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Upload failed." });
    } finally {
      setUploading(false);
    }
  };

  const handleQuarantineReview = async (fileId: string, approve: boolean) => {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const res = await apiRequest<{ data: FileAssetRow }>(
        `/api/v1/institutes/current/content/files/${fileId}/quarantine-review`,
        { method: "POST", body: { approve, reason: reviewReason } },
      );
      setNotice(`File '${res.data.original_filename}' marked ${res.data.scan_status} with audit trail.`);
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Quarantine review failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const chosenBatch = batches.find((b) => b.id === batchId);
      await apiRequest("/api/v1/institutes/current/content/resources", {
        method: "POST",
        body: {
          title,
          description,
          chapter,
          subject_id: subjectId,
          branch_id: chosenBatch?.branch || null,
          course_id: chosenBatch?.course || null,
          resource_type: resourceType,
          file_asset_id: fileAssetId || null,
          external_url: externalUrl,
          allow_offline_download: allowOffline,
          audiences: [{ scope_type: "BATCH", batch_id: batchId }],
          publish_now: false,
        },
      });
      setTitle("");
      setChapter("");
      setDescription("");
      setShowCreate(false);
      setNotice("Learning resource created in DRAFT state. Publish once its attached file is CLEAN.");
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Could not create resource." });
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (id: string, action: "publish" | "archive") => {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/content/resources/${id}/${action}`, { method: "POST" });
      setNotice(`Resource ${action === "publish" ? "published to eligible students" : "archived and offline entitlements revoked"}.`);
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : `Could not ${action} resource.` });
    } finally {
      setBusy(false);
    }
  };

  const filtered = resources.filter(
    (r) =>
      !search ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.subject_name.toLowerCase().includes(search.toLowerCase()) ||
      r.chapter.toLowerCase().includes(search.toLowerCase()),
  );
  const quarantinedFiles = files.filter((f) => f.scan_status === "QUARANTINED");
  const cleanFiles = files.filter((f) => f.is_downloadable);
  const canApproveQuarantine = hasPermission("lms.file.approve_quarantine");

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Learning", href: "/institute/learning" }, { label: "Resource Library" }]}
        title="Private Learning Resources & Quarantine Queue"
        description="Files are stored outside public web roots, signature-validated, held fail-closed in quarantine until cleared, and streamed strictly via authenticated authorization checks."
        action={
          hasPermission("lms.content.manage") ? (
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
            >
              {showCreate ? "Close Authoring Panel" : "+ Upload & Create Resource"}
            </button>
          ) : null
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={loadAll} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {/* Storage Usage Bar */}
      {storage ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              <strong>Backend:</strong> <code className="font-mono">{storage.storage_backend}</code>
            </span>
            <span>
              <strong>Scanner:</strong> <code className="font-mono">{storage.scanner_backend}</code>
            </span>
            <span>
              <strong>Used:</strong>{" "}
              <span className="font-mono">
                {(storage.used_bytes / 1024).toFixed(1)} KB ({storage.file_count} files)
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              label={`${storage.quarantined_count} Quarantined`}
              variant={storage.quarantined_count > 0 ? "warning" : "neutral"}
            />
            <StatusBadge label={`${storage.rejected_count} Rejected`} variant="danger" />
          </div>
        </div>
      ) : null}

      {/* Upload & Create Resource Panel */}
      {showCreate ? (
        <div className="mb-6 grid gap-5 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 lg:grid-cols-2">
          <form onSubmit={handleUpload} className="space-y-3 border-b pb-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-5">
            <h2 className="text-sm font-semibold text-[#14171A]">1. Private File Upload (Signature + Quarantine)</h2>
            <p className="text-xs text-[#717680]">
              Allowed formats: PDF, PNG, JPEG, WEBP, TXT, DOCX, PPTX, XLSX. Executables, scripts, and malformed archives
              are rejected immediately.
            </p>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.docx,.pptx,.xlsx"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              className="block w-full rounded-lg border border-[#D8D7D1] p-2 text-xs"
            />
            <button
              type="submit"
              disabled={uploading || !uploadFile}
              className="rounded-lg bg-[#14171A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1F2937] disabled:opacity-50"
            >
              {uploading ? "Uploading & Validating..." : "Upload to Private Storage"}
            </button>
            {lastUploadedFileId ? (
              <p className="font-mono text-[11px] text-[#1B439B]">Last uploaded asset ID: {lastUploadedFileId}</p>
            ) : null}
          </form>

          <form onSubmit={handleCreateResource} className="space-y-3">
            <h2 className="text-sm font-semibold text-[#14171A]">2. Create Scoped Learning Resource</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#374151]">Resource Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Electrostatics Formula Sheet"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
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
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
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
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">Chapter / Topic</label>
                <input
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value)}
                  placeholder="Chapter 7: Rotational Motion"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">Resource Type</label>
                <select
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
                >
                  <option value="NOTE">Study Notes</option>
                  <option value="PDF">PDF Document</option>
                  <option value="WORKSHEET">Worksheet</option>
                  <option value="REFERENCE">Reference Material</option>
                  <option value="EXTERNAL_LINK">Validated HTTPS Link</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#374151]">Attach Validated File Asset</label>
                <select
                  value={fileAssetId}
                  onChange={(e) => setFileAssetId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
                >
                  <option value="">-- Optional / External Link Only --</option>
                  {files.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.original_filename} [{f.scan_status}] ({(f.file_size_bytes / 1024).toFixed(1)} KB)
                    </option>
                  ))}
                </select>
              </div>
              {resourceType === "EXTERNAL_LINK" ? (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#374151]">HTTPS URL</label>
                  <input
                    type="url"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://ncert.nic.in/..."
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
                  />
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
                  <input
                    type="checkbox"
                    checked={allowOffline}
                    onChange={(e) => setAllowOffline(e.target.checked)}
                  />
                  Allow eligible mobile students to download for offline study (entitlement-tracked)
                </label>
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
            >
              Create Resource Draft
            </button>
          </form>
        </div>
      ) : null}

      {/* Quarantine Security Review Queue */}
      {quarantinedFiles.length > 0 ? (
        <section id="quarantine" className="mb-6 rounded-lg border border-[#FDE68A] bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#92400E]">
                Quarantined Uploads Awaiting Security Clearance ({quarantinedFiles.length})
              </h2>
              <p className="text-xs text-[#717680]">
                Files remain strictly blocked from student download until external ClamAV scan or audited Owner/Admin review.
              </p>
            </div>
            {canApproveQuarantine ? (
              <input
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                aria-label="Quarantine review audit reason"
                className="w-full sm:w-72 rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-xs"
                placeholder="Audit reason for approval/rejection"
              />
            ) : null}
          </div>
          <div className="divide-y divide-[#E6E5E0]">
            {quarantinedFiles.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-[#14171A]">{f.original_filename}</p>
                  <p className="font-mono text-[11px] text-[#717680]">
                    {f.detected_content_type} · {f.file_size_bytes} B · SHA256 {f.sha256_checksum.slice(0, 14)}…
                  </p>
                  <p className="text-xs text-[#92400E]">{f.scan_detail}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge label={f.scan_status} variant="warning" />
                  {canApproveQuarantine ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuarantineReview(f.id, true)}
                        className="rounded-lg bg-[#1B439B] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#15357A]"
                      >
                        Approve CLEAN
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuarantineReview(f.id, false)}
                        className="rounded-lg border border-[#FCA5A5] bg-white px-2.5 py-1 text-xs font-medium text-[#991B1B]"
                      >
                        Reject
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-[#717680]">Owner/Admin review required</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Search & Resource Table */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search resources by title, subject, or chapter..."
          className="w-full max-w-md rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
        />
        <span className="text-xs text-[#717680]">
          {cleanFiles.length} CLEAN private file(s) ready · {filtered.length} resource(s) shown
        </span>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No learning resources found"
          description="Upload a validated PDF or note and associate it with a subject and batch."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
            <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
              <thead className="bg-[#FBFAF8] text-xs uppercase text-[#525866]">
                <tr>
                  <th className="px-4 py-2.5">Resource</th>
                  <th className="px-4 py-2.5">Subject / Audience</th>
                  <th className="px-4 py-2.5">File &amp; Scan</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E5E0]">
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    className={selectedResource?.id === r.id ? "bg-[#EEF3FF]" : "hover:bg-[#FBFAF8]"}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedResource(r)}
                        className="text-left font-medium text-[#14171A] hover:text-[#1B439B]"
                      >
                        {r.title}
                      </button>
                      <p className="text-xs text-[#717680]">
                        {r.chapter || r.resource_type} · v{r.current_version_number}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-[#14171A]">{r.subject_name}</p>
                      <p className="text-[#717680]">
                        {r.audiences.map((a) => a.batch_name || a.course_name || a.scope_type).join(", ")}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.current_file_summary ? (
                        <div>
                          <p className="truncate max-w-[160px] font-mono text-[11px]">
                            {r.current_file_summary.original_filename}
                          </p>
                          <StatusBadge
                            label={r.current_file_summary.scan_status}
                            variant={r.current_file_summary.is_downloadable ? "success" : "warning"}
                          />
                        </div>
                      ) : (
                        <span className="text-[#717680]">External / Text</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {r.current_file_summary?.is_downloadable ? (
                          <a
                            href={`/api/v1/institutes/current/content/files/${r.current_file_summary.id}/download`}
                            className="rounded-lg border border-[#D8D7D1] px-2 py-1 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
                          >
                            Download
                          </a>
                        ) : null}
                        {r.status === "DRAFT" && hasPermission("lms.content.manage") ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTransition(r.id, "publish")}
                            className="rounded bg-[#1B439B] px-2 py-1 text-xs font-medium text-white"
                          >
                            Publish
                          </button>
                        ) : null}
                        {r.status === "PUBLISHED" && hasPermission("lms.content.manage") ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTransition(r.id, "archive")}
                            className="rounded-lg border border-[#D8D7D1] px-2 py-1 text-xs text-[#717680]"
                          >
                            Archive
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Resource Detail & Version History Panel */}
          <aside className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            {selectedResource || filtered[0] ? (
              (() => {
                const cur = selectedResource || filtered[0];
                return (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1B439B]">
                          Resource Detail &amp; Versions
                        </p>
                        <h3 className="mt-0.5 text-sm font-semibold text-[#14171A]">{cur.title}</h3>
                      </div>
                      <StatusBadge label={cur.status} />
                    </div>
                    <p className="text-xs text-[#525866]">{cur.description || "No additional notes."}</p>
                    <dl className="space-y-1.5 border-y border-[#E6E5E0] py-3 text-xs">
                      <div className="flex justify-between">
                        <dt className="text-[#717680]">Subject</dt>
                        <dd className="font-medium text-[#14171A]">{cur.subject_name}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#717680]">Offline Eligible</dt>
                        <dd className="font-mono">{cur.allow_offline_download ? `Yes (${cur.offline_ttl_days}d TTL)` : "No"}</dd>
                      </div>
                      {cur.current_file_summary ? (
                        <div className="flex justify-between">
                          <dt className="text-[#717680]">SHA-256</dt>
                          <dd className="font-mono text-[11px]">{cur.current_file_summary.sha256_checksum.slice(0, 16)}…</dd>
                        </div>
                      ) : null}
                    </dl>
                    <div>
                      <p className="mb-2 text-xs font-semibold text-[#14171A]">
                        Immutable Version History ({(cur.versions || []).length})
                      </p>
                      <div className="space-y-2">
                        {(cur.versions || []).map((v) => (
                          <div key={v.id} className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-2.5 text-xs">
                            <div className="flex justify-between font-medium">
                              <span className="font-mono text-[#1B439B]">v{v.version_number}</span>
                              <span className="text-[#717680]">{new Date(v.created_at).toLocaleDateString()}</span>
                            </div>
                            <p className="mt-0.5 text-[#374151]">{v.change_notes || "Initial version"}</p>
                            {v.file_filename ? (
                              <p className="mt-0.5 font-mono text-[11px] text-[#717680]">{v.file_filename}</p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                );
              })()
            ) : null}
          </aside>
        </div>
      )}
    </AppShell>
  );
}
