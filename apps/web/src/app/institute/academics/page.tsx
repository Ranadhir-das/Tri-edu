"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface AcademicYearRow {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
}

interface SubjectRow {
  id: string;
  code: string;
  name: string;
  status: string;
}

interface CourseRow {
  id: string;
  code: string;
  name: string;
  academic_level: string;
  status: string;
  subjects: Array<{ id: string; code: string; name: string }>;
}

interface ClassroomRow {
  id: string;
  branch_code: string;
  branch_name: string;
  code: string;
  name: string;
  capacity: number;
  room_type: string;
  status: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function AcademicsConfigPage() {
  const { me, hasPermission } = useAuth();
  const [years, setYears] = useState<AcademicYearRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [rooms, setRooms] = useState<ClassroomRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Forms
  const [ayCode, setAyCode] = useState("");
  const [ayName, setAyName] = useState("");
  const [ayStart, setAyStart] = useState("2026-04-01");
  const [ayEnd, setAyEnd] = useState("2027-03-31");

  const [subCode, setSubCode] = useState("");
  const [subName, setSubName] = useState("");

  const [crsCode, setCrsCode] = useState("");
  const [crsName, setCrsName] = useState("");
  const [crsLevel, setCrsLevel] = useState("Class 12");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);

  const [roomBranchId, setRoomBranchId] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [roomName, setRoomName] = useState("");
  const [roomCap, setRoomCap] = useState("40");
  const [roomType, setRoomType] = useState("PHYSICAL");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [yRes, sRes, cRes, rRes, bRes] = await Promise.all([
        apiRequest<{ data: AcademicYearRow[] }>("/api/v1/institutes/current/academics/academic-years"),
        apiRequest<{ data: SubjectRow[] }>("/api/v1/institutes/current/academics/subjects"),
        apiRequest<{ data: CourseRow[] }>("/api/v1/institutes/current/academics/courses"),
        apiRequest<{ data: ClassroomRow[] }>("/api/v1/institutes/current/academics/classrooms"),
        apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
      ]);
      setYears(yRes.data);
      setSubjects(sRes.data);
      setCourses(cRes.data);
      setRooms(rRes.data);
      setBranches(bRes.data);
      setRoomBranchId((prev) => prev || bRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load academic setup." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [yRes, sRes, cRes, rRes, bRes] = await Promise.all([
          apiRequest<{ data: AcademicYearRow[] }>("/api/v1/institutes/current/academics/academic-years"),
          apiRequest<{ data: SubjectRow[] }>("/api/v1/institutes/current/academics/subjects"),
          apiRequest<{ data: CourseRow[] }>("/api/v1/institutes/current/academics/courses"),
          apiRequest<{ data: ClassroomRow[] }>("/api/v1/institutes/current/academics/classrooms"),
          apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
        ]);
        if (!active) return;
        setYears(yRes.data);
        setSubjects(sRes.data);
        setCourses(cRes.data);
        setRooms(rRes.data);
        setBranches(bRes.data);
        setRoomBranchId((prev) => prev || bRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load academic setup." },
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

  const canManage = hasPermission("academics.manage");

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/academic-years", {
        method: "POST",
        body: { code: ayCode, name: ayName, start_date: ayStart, end_date: ayEnd, status: "ACTIVE" },
      });
      setAyCode("");
      setAyName("");
      setNotice("Academic year configured.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to add academic year." });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/subjects", {
        method: "POST",
        body: { code: subCode, name: subName },
      });
      setSubCode("");
      setSubName("");
      setNotice("Subject added to institute catalog.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to add subject." });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/courses", {
        method: "POST",
        body: {
          code: crsCode,
          name: crsName,
          academic_level: crsLevel,
          subject_ids: selectedSubjectIds,
          status: "ACTIVE",
        },
      });
      setCrsCode("");
      setCrsName("");
      setSelectedSubjectIds([]);
      setNotice("Course and subject mappings created.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to create course." });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/classrooms", {
        method: "POST",
        body: {
          branch_id: roomBranchId,
          code: roomCode,
          name: roomName,
          capacity: Number(roomCap),
          room_type: roomType,
        },
      });
      setRoomCode("");
      setRoomName("");
      setNotice("Branch classroom registered.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to add classroom." });
    } finally {
      setBusy(false);
    }
  };

  const toggleSubj = (id: string) => {
    setSelectedSubjectIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Academic Configuration" }]}
        title="Academic Years, Courses, Subjects & Classrooms"
        description="Configure academic structure with non-destructive historical integrity across all authorized branches."
        action={
          <Link
            href="/institute/batches"
            className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
          >
            Manage Batches
          </Link>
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

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Academic Years */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">Academic Years ({years.length})</h2>
            {years.length === 0 ? (
              <EmptyState title="No academic years" description="Create an active academic year to schedule batches." />
            ) : (
              <div className="overflow-x-auto ed-scrollbar">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                  <thead className="bg-[#FBFAF8] text-[#525866]">
                    <tr>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Duration</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {years.map((y) => (
                      <tr key={y.id}>
                        <td className="px-3 py-2 font-mono font-medium text-[#14171A]">{y.code}</td>
                        <td className="px-3 py-2 text-[#14171A]">{y.name}</td>
                        <td className="px-3 py-2 font-mono text-[#525866]">
                          {y.start_date} → {y.end_date}
                        </td>
                        <td className="px-3 py-2"><StatusBadge label={y.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canManage ? (
              <form onSubmit={handleCreateYear} className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#E6E5E0] pt-3">
                <input
                  required
                  value={ayCode}
                  onChange={(e) => setAyCode(e.target.value)}
                  placeholder="AY-2027-28"
                  aria-label="Academic year code"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <input
                  required
                  value={ayName}
                  onChange={(e) => setAyName(e.target.value)}
                  placeholder="Academic Year 2027-28"
                  aria-label="Academic year name"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="date"
                  required
                  value={ayStart}
                  onChange={(e) => setAyStart(e.target.value)}
                  aria-label="Start date"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="date"
                  required
                  value={ayEnd}
                  onChange={(e) => setAyEnd(e.target.value)}
                  aria-label="End date"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="col-span-2 rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                >
                  Add Academic Year
                </button>
              </form>
            ) : null}
          </section>

          {/* Subjects */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">Subjects Catalog ({subjects.length})</h2>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] px-2.5 py-1 text-xs text-[#14171A]"
                >
                  <span className="font-mono font-semibold text-[#1B439B]">{s.code}</span>
                  <span>{s.name}</span>
                </span>
              ))}
            </div>
            {canManage ? (
              <form onSubmit={handleCreateSubject} className="grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-[#E6E5E0] pt-3">
                <input
                  required
                  value={subCode}
                  onChange={(e) => setSubCode(e.target.value)}
                  placeholder="BIO"
                  aria-label="Subject code"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <input
                  required
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="Biology"
                  aria-label="Subject name"
                  className="col-span-2 rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="col-span-3 rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                >
                  Add Subject
                </button>
              </form>
            ) : null}
          </section>

          {/* Courses */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">Courses &amp; Subject Mappings ({courses.length})</h2>
            <div className="space-y-2.5">
              {courses.map((c) => (
                <div key={c.id} className="rounded-lg border border-[#E6E5E0] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-[#14171A]">
                      {c.name} <span className="font-mono text-xs text-[#717680]">({c.code})</span>
                    </p>
                    <StatusBadge label={c.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-[#717680]">{c.academic_level || "General Level"}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {c.subjects.map((s) => (
                      <span key={s.id} className="rounded bg-[#FFFFFF] px-2 py-0.5 text-[11px] text-[#374151]">
                        {s.code}: {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {canManage ? (
              <form onSubmit={handleCreateCourse} className="space-y-2.5 border-t border-[#E6E5E0] pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    required
                    value={crsCode}
                    onChange={(e) => setCrsCode(e.target.value)}
                    placeholder="NEET-26"
                    aria-label="Course code"
                    className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    required
                    value={crsName}
                    onChange={(e) => setCrsName(e.target.value)}
                    placeholder="NEET Medical 2026"
                    aria-label="Course name"
                    className="col-span-2 rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <input
                  value={crsLevel}
                  onChange={(e) => setCrsLevel(e.target.value)}
                  placeholder="Academic Level (e.g. Class 12)"
                  aria-label="Academic level"
                  className="w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  {subjects.map((s) => (
                    <label key={s.id} className="flex items-center gap-1 text-xs text-[#374151]">
                      <input
                        type="checkbox"
                        checked={selectedSubjectIds.includes(s.id)}
                        onChange={() => toggleSubj(s.id)}
                      />
                      {s.code}
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                >
                  Create Course
                </button>
              </form>
            ) : null}
          </section>

          {/* Classrooms */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">Branch Classrooms ({rooms.length})</h2>
            <div className="overflow-x-auto ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                <thead className="bg-[#FBFAF8] text-[#525866]">
                  <tr>
                    <th className="px-3 py-2">Branch</th>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2 text-right">Seats</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {rooms.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono text-[#525866]">{r.branch_code}</td>
                      <td className="px-3 py-2 font-medium text-[#14171A]">
                        {r.name} <span className="font-mono text-[#717680]">({r.code})</span>
                      </td>
                      <td className="px-3 py-2"><StatusBadge label={r.room_type} /></td>
                      <td className="px-3 py-2 text-right font-mono text-[#14171A]">{r.capacity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canManage ? (
              <form onSubmit={handleCreateRoom} className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#E6E5E0] pt-3">
                <select
                  value={roomBranchId}
                  onChange={(e) => setRoomBranchId(e.target.value)}
                  aria-label="Room branch"
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
                <select
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value)}
                  aria-label="Room type"
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="PHYSICAL">Physical</option>
                  <option value="HYBRID">Hybrid</option>
                  <option value="LAB">Lab</option>
                </select>
                <input
                  required
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value)}
                  placeholder="R-201"
                  aria-label="Room code"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <input
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Lecture Hall B"
                  aria-label="Room name"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={roomCap}
                  onChange={(e) => setRoomCap(e.target.value)}
                  aria-label="Room capacity"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !roomBranchId}
                  className="rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                >
                  Add Classroom
                </button>
              </form>
            ) : null}
          </section>
        </div>
      )}
    </AppShell>
  );
}
