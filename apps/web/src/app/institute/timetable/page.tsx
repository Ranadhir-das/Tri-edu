"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface SlotRow {
  id: string;
  branch_code: string;
  batch_code: string;
  batch_name: string;
  subject_name: string;
  teacher_name: string;
  classroom_name: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  teaching_mode: string;
  status: string;
}

interface SessionRow {
  id: string;
  branch_code: string;
  batch_code: string;
  batch_name: string;
  subject_name: string;
  teacher_name: string;
  substitute_teacher_name: string | null;
  classroom_name: string | null;
  teaching_mode: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  status: string;
  topic: string;
  reschedule_count: number;
}

interface OptionItem {
  id?: string;
  membership_id?: string;
  code?: string;
  name?: string;
  full_name?: string;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function TimetableAndClassesPage() {
  const { me, hasPermission } = useAuth();
  const [slots, setSlots] = useState<SlotRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [batches, setBatches] = useState<OptionItem[]>([]);
  const [subjects, setSubjects] = useState<OptionItem[]>([]);
  const [teachers, setTeachers] = useState<OptionItem[]>([]);
  const [rooms, setRooms] = useState<OptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Add slot form
  const [batchId, setBatchId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("11:30");
  const [mode, setMode] = useState("PHYSICAL");

  // Generate sessions (lazy initializers satisfy react-hooks/purity)
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [genStart, setGenStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [genEnd, setGenEnd] = useState(() =>
    new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const [slRes, seRes, bRes, sRes, tRes, rRes] = await Promise.all([
        apiRequest<{ data: SlotRow[] }>("/api/v1/institutes/current/academics/timetable-slots"),
        apiRequest<PaginatedResponse<SessionRow>>("/api/v1/institutes/current/academics/sessions?page_size=30"),
        apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/academics/batches?page_size=50"),
        apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/subjects"),
        apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/teachers"),
        apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/classrooms"),
      ]);
      setSlots(slRes.data);
      setSessions(seRes.data);
      setBatches(bRes.data);
      setSubjects(sRes.data);
      setTeachers(tRes.data);
      setRooms(rRes.data);
      setBatchId((p) => p || bRes.data[0]?.id || "");
      setSubjectId((p) => p || sRes.data[0]?.id || "");
      setTeacherId((p) => p || tRes.data[0]?.membership_id || "");
      setRoomId((p) => p || rRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load timetable." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [slRes, seRes, bRes, sRes, tRes, rRes] = await Promise.all([
          apiRequest<{ data: SlotRow[] }>("/api/v1/institutes/current/academics/timetable-slots"),
          apiRequest<PaginatedResponse<SessionRow>>("/api/v1/institutes/current/academics/sessions?page_size=30"),
          apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/academics/batches?page_size=50"),
          apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/subjects"),
          apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/teachers"),
          apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/classrooms"),
        ]);
        if (!active) return;
        setSlots(slRes.data);
        setSessions(seRes.data);
        setBatches(bRes.data);
        setSubjects(sRes.data);
        setTeachers(tRes.data);
        setRooms(rRes.data);
        setBatchId((p) => p || bRes.data[0]?.id || "");
        setSubjectId((p) => p || sRes.data[0]?.id || "");
        setTeacherId((p) => p || tRes.data[0]?.membership_id || "");
        setRoomId((p) => p || rRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load timetable." },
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

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/timetable-slots", {
        method: "POST",
        body: {
          batch_id: batchId,
          subject_id: subjectId,
          teacher_membership_id: teacherId,
          classroom_id: mode === "ONLINE" ? null : roomId || null,
          day_of_week: Number(dayOfWeek),
          start_time: startTime,
          end_time: endTime,
          effective_from: todayIso,
          teaching_mode: mode,
        },
      });
      setNotice("Weekly timetable slot added (conflict-free verified on server).");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message }
          : { message: "Schedule conflict or validation error." },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSessions = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const res = await apiRequest<{ data: { created_count: number } }>(
        "/api/v1/institutes/current/academics/timetable-slots/generate-sessions",
        {
          method: "POST",
          body: { start_date: genStart, end_date: genEnd },
        },
      );
      setNotice(`Generated ${res.data.created_count} concrete class session(s) respecting holiday exceptions.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Session generation failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleSessionAction = async (sessionId: string, action: "start" | "complete" | "cancel") => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/academics/sessions/${sessionId}/${action}`, {
        method: "POST",
        body: action === "cancel" ? { reason: "Cancelled by schedule administrator." } : {},
      });
      setNotice(`Session transitioned: ${action.toUpperCase()}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Session action failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Timetable & Classes" }]}
        title="Weekly Timetable & Class Sessions"
        description="Conflict-checked recurring schedules (teacher, room, and batch overlaps prevented server-side) and UTC-backed class session lifecycle."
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
          {/* Weekly Mon–Sun Timetable Grid */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#14171A]">Weekly Recurring Timetable Grid</h2>
              <span className="text-xs text-[#717680]">
                Online &amp; Hybrid sessions store scheduling metadata in Gate F (Live video rooms activate in Gate H)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {DAYS.map((dayLabel, idx) => {
                const daySlots = slots.filter((s) => s.day_of_week === idx);
                return (
                  <div key={dayLabel} className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-2.5">
                    <p className="mb-2 border-b border-[#E6E5E0] pb-1 text-xs font-semibold uppercase tracking-wide text-[#374151]">
                      {dayLabel}
                    </p>
                    {daySlots.length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-[#9CA3AF]">No slots</p>
                    ) : (
                      <div className="space-y-2">
                        {daySlots.map((slot) => (
                          <div key={slot.id} className="rounded-lg border border-[#D8D7D1] bg-white p-2 text-xs shadow-xs">
                            <p className="font-mono text-[11px] font-semibold text-[#1B439B]">
                              {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                            </p>
                            <p className="mt-0.5 font-medium text-[#14171A]">{slot.subject_name}</p>
                            <p className="text-[11px] text-[#525866]">{slot.batch_code} · {slot.teacher_name}</p>
                            <div className="mt-1 flex items-center justify-between">
                              <span className="text-xs text-[#717680]">{slot.classroom_name || "Online"}</span>
                              <StatusBadge label={slot.teaching_mode} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Concrete Class Sessions */}
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#14171A]">Concrete Class Sessions ({sessions.length})</h2>
                {canManage ? (
                  <form onSubmit={handleGenerateSessions} className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      value={genStart}
                      onChange={(e) => setGenStart(e.target.value)}
                      aria-label="Generate from date"
                      className="rounded-lg border border-[#D8D7D1] px-2 py-1 text-xs"
                    />
                    <input
                      type="date"
                      value={genEnd}
                      onChange={(e) => setGenEnd(e.target.value)}
                      aria-label="Generate to date"
                      className="rounded-lg border border-[#D8D7D1] px-2 py-1 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded bg-[#1B439B] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#15357A]"
                    >
                      Generate Sessions
                    </button>
                  </form>
                ) : null}
              </div>

              {sessions.length === 0 ? (
                <EmptyState
                  title="No class sessions generated yet"
                  description="Use Generate Sessions above or create a weekly timetable slot first."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                    <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                      <tr>
                        <th className="px-3 py-2">Start (Local)</th>
                        <th className="px-3 py-2">Batch &amp; Subject</th>
                        <th className="px-3 py-2">Teacher / Room</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E5E0]">
                      {sessions.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2.5 font-mono text-[#14171A]">
                            {new Date(s.scheduled_start_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-[#14171A]">{s.subject_name}</p>
                            <p className="text-[#717680]">{s.batch_name} ({s.batch_code})</p>
                          </td>
                          <td className="px-3 py-2.5 text-[#374151]">
                            <p>{s.substitute_teacher_name ? `${s.substitute_teacher_name} (Sub)` : s.teacher_name}</p>
                            <p className="text-[#717680]">{s.classroom_name || s.teaching_mode}</p>
                          </td>
                          <td className="px-3 py-2.5"><StatusBadge label={s.status} /></td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="flex justify-end gap-1.5">
                              {s.status === "SCHEDULED" ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSessionAction(s.id, "start")}
                                  className="rounded bg-[#1B439B] px-2 py-1 text-[11px] font-medium text-white"
                                >
                                  Start
                                </button>
                              ) : null}
                              {s.status === "STARTED" ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSessionAction(s.id, "complete")}
                                  className="rounded-lg border border-[#1B439B] bg-white px-2 py-1 text-[11px] font-medium text-[#1B439B]"
                                >
                                  Complete
                                </button>
                              ) : null}
                              <Link
                                href={`/institute/attendance?session=${s.id}`}
                                className="rounded-lg border border-[#D8D7D1] bg-white px-2 py-1 text-[11px] font-medium text-[#14171A] hover:border-[#1B439B]"
                              >
                                Attendance
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Add Weekly Slot Form */}
            {canManage ? (
              <form onSubmit={handleCreateSlot} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#14171A]">Add Weekly Timetable Slot</h2>
                <p className="text-xs text-[#717680]">
                  Overlapping teacher, classroom, or batch schedules are blocked transactionally (HTTP 409).
                </p>
                <select
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  aria-label="Batch"
                  className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  aria-label="Subject"
                  className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  aria-label="Teacher"
                  className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {teachers.map((t) => (
                    <option key={t.membership_id} value={t.membership_id}>{t.full_name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                    aria-label="Teaching mode"
                    className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="PHYSICAL">Physical</option>
                    <option value="HYBRID">Hybrid</option>
                    <option value="ONLINE">Online</option>
                  </select>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(e.target.value)}
                    aria-label="Day of week"
                    className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                  >
                    {DAYS.map((d, i) => (
                      <option key={d} value={i}>{d}</option>
                    ))}
                  </select>
                </div>
                {mode !== "ONLINE" ? (
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    aria-label="Classroom"
                    className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name} ({r.code})</option>
                    ))}
                  </select>
                ) : null}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    aria-label="Start time"
                    className="rounded-lg border border-[#D8D7D1] px-2.5 py-2 text-xs"
                  />
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    aria-label="End time"
                    className="rounded-lg border border-[#D8D7D1] px-2.5 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !batchId || !subjectId || !teacherId}
                  className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
                >
                  {busy ? "Checking conflicts..." : "Save Timetable Slot"}
                </button>
              </form>
            ) : null}
          </div>
        </div>
      )}
    </AppShell>
  );
}
