"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Radio, Video } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface StudentLiveRoom {
  id: string;
  title: string;
  subject_name: string;
  batch_name: string;
  branch_name: string;
  teaching_mode: string;
  host_teacher_name: string;
  status: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  min_attendance_duration_pct: number;
  livekit_mode: string;
}

export default function StudentLiveClassesPage() {
  const router = useRouter();
  const { me, loading: authLoading } = useAuth();
  const [rooms, setRooms] = useState<StudentLiveRoom[]>([]);
  const [livekitMode, setLivekitMode] = useState("LOCAL_CONTRACT_SIMULATION");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState("");

  const loadRooms = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: { livekit_mode: string; rooms: StudentLiveRoom[] } }>(
        "/api/v1/institutes/current/live-classes/rooms",
      );
      setRooms(res.data.rooms);
      setLivekitMode(res.data.livekit_mode);
      setError("");
      setDenied("");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        setDenied(err.message);
      } else {
        setError(err instanceof ApiClientError ? err.message : "Could not load live classrooms.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !me) {
      router.replace("/login");
      return;
    }
    if (!me?.active_membership) return;
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: { livekit_mode: string; rooms: StudentLiveRoom[] } }>(
          "/api/v1/institutes/current/live-classes/rooms",
        );
        if (!active) return;
        setRooms(res.data.rooms);
        setLivekitMode(res.data.livekit_mode);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 403) {
          setDenied(err.message);
        } else {
          setError(err instanceof ApiClientError ? err.message : "Could not load live classrooms.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, me, router]);

  if (denied) {
    return (
      <AppShell surface="student">
        <PermissionDeniedView contextLabel={denied} returnHref="/account" />
      </AppShell>
    );
  }

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[
          { label: me?.active_membership?.institute_name || "Institute" },
          { label: "Live Classrooms" },
        ]}
        title="My Live Classrooms"
        description="Join active ONLINE and HYBRID classes for your enrolled batches. Attendance requires sustained live participation verified by your teacher."
        action={<StatusBadge label={livekitMode} />}
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadRooms} />
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : rooms.length === 0 ? (
        <EmptyState
          title="No live classrooms scheduled for your enrolled batches"
          description="When your teacher schedules an ONLINE or HYBRID class session, it will appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rooms.map((r) => (
            <div key={r.id} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    {r.status === "LIVE" ? (
                      <Radio className="h-4 w-4 text-[#166534]" />
                    ) : (
                      <Video className="h-4 w-4 text-[#717680]" />
                    )}
                    <h2 className="text-sm font-semibold text-[#14171A]">{r.title}</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-[#717680]">
                    {r.subject_name} · {r.batch_name} · Teacher: {r.host_teacher_name}
                  </p>
                </div>
                <StatusBadge label={r.status} />
              </div>

              <p className="font-mono text-xs text-[#525866]">
                Scheduled: {new Date(r.scheduled_start_at).toLocaleString()} · Minimum attendance presence: ≥{" "}
                {r.min_attendance_duration_pct}%
              </p>

              <div className="flex items-center justify-end border-t border-[#E6E5E0] pt-3">
                {r.status === "LIVE" ? (
                  <Link
                    href={`/student/live-classes/${r.id}`}
                    className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
                  >
                    Enter Classroom &amp; Pre-Join Check →
                  </Link>
                ) : r.status === "ENDED" ? (
                  <Link
                    href={`/student/live-classes/${r.id}`}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#14171A]"
                  >
                    View Session Summary
                  </Link>
                ) : (
                  <span className="text-xs text-[#717680]">Opens once teacher starts the class</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
