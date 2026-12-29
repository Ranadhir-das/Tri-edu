import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  MobileApiError,
  MobileAssignmentRow,
  MobileOfflineManifestItem,
  MobileResourceRow,
  MobileStudentExamRow,
} from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";
import {
  CachedResourceRecord,
  OfflineStorageSummary,
  sharedResourceOfflineStore,
} from "../../src/offline/resourceOfflineStore";
import { colors, radii, spacing } from "@edtech/design-tokens";

export default function StudentLearnScreen() {
  const { me, client } = useMobileAuth();
  const [resources, setResources] = useState<MobileResourceRow[]>([]);
  const [manifest, setManifest] = useState<MobileOfflineManifestItem[]>([]);
  const [cached, setCached] = useState<Array<CachedResourceRecord & { isExpired: boolean }>>([]);
  const [storage, setStorage] = useState<OfflineStorageSummary>({ fileCount: 0, totalBytes: 0, expiredCount: 0 });
  const [assignments, setAssignments] = useState<MobileAssignmentRow[]>([]);
  const [exams, setExams] = useState<MobileStudentExamRow[]>([]);
  const [search, setSearch] = useState("");
  const [hwDraft, setHwDraft] = useState("");
  const [activeHwId, setActiveHwId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accountId = me?.user.id ?? "";
  const instituteId = me?.active_membership?.institute_id ?? "";
  const membershipId = me?.active_membership?.id ?? "";

  const refreshCacheView = useCallback(async () => {
    if (!accountId || !instituteId || !membershipId) return;
    const [list, summary] = await Promise.all([
      sharedResourceOfflineStore.listCachedResources(accountId, instituteId, membershipId),
      sharedResourceOfflineStore.getStorageSummary(accountId, instituteId, membershipId),
    ]);
    setCached(list);
    setStorage(summary);
  }, [accountId, instituteId, membershipId]);

  const loadAll = useCallback(async () => {
    if (!client || !accountId || !instituteId || !membershipId) return;
    setError(null);
    try {
      const [resList, manList, hwList, exList] = await Promise.all([
        client.getResources(),
        client.getOfflineManifest().catch(() => [] as MobileOfflineManifestItem[]),
        client.getAssignments(),
        client.getExams(),
      ]);
      setResources(resList);
      setManifest(manList);
      setAssignments(hwList);
      setExams(exList);
      await sharedResourceOfflineStore.reconcileWithManifest(accountId, instituteId, membershipId, manList);
      await refreshCacheView();
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Offline mode — showing locally downloaded materials.");
      await refreshCacheView();
    }
  }, [client, accountId, instituteId, membershipId, refreshCacheView]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDownloadOffline = async (res: MobileResourceRow) => {
    if (!client || !res.current_file_summary) return;
    const item = manifest.find((m) => m.resource_id === res.id);
    if (!item) {
      setError("This material is not currently entitled for offline download.");
      return;
    }
    setError(null);
    try {
      await sharedResourceOfflineStore.downloadAndCacheResource({
        client,
        accountId,
        instituteId,
        membershipId,
        item,
      });
      setStatusMsg(`Saved '${res.title}' offline with verified SHA-256 checksum.`);
      await refreshCacheView();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Offline download failed.");
    }
  };

  const handleRemoveOffline = async (resourceId: string) => {
    await sharedResourceOfflineStore.removeCachedResource(accountId, instituteId, membershipId, resourceId);
    setStatusMsg("Removed downloaded file from local storage.");
    await refreshCacheView();
  };

  const handleSubmitHw = async (assignmentId: string) => {
    if (!client || !hwDraft.trim()) return;
    const idem = `mob-hw-${assignmentId}-${Date.now()}`;
    try {
      await client.submitAssignment(assignmentId, { answer_text: hwDraft, idempotency_key: idem });
      setStatusMsg("Homework submitted with server version receipt.");
      setActiveHwId(null);
      setHwDraft("");
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 0) {
        await sharedResourceOfflineStore.enqueueHomeworkSubmission({
          accountId,
          instituteId,
          membershipId,
          assignmentId,
          answerText: hwDraft,
          idempotencyKey: idem,
        });
        setStatusMsg("Offline — homework queued with idempotency key for safe sync when reconnected.");
        setActiveHwId(null);
        setHwDraft("");
      } else {
        setError(err instanceof Error ? err.message : "Submission failed.");
      }
    }
  };

  const filtered = resources.filter(
    (r) =>
      !search ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.subject_name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <MobileScreenShell
      title="Learn"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {error ? <Text style={styles.errBox}>{error}</Text> : null}
      {statusMsg ? <Text style={styles.okBox}>{statusMsg}</Text> : null}

      {/* Offline Storage Summary */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Protected Offline Study Cache</Text>
        <Text style={styles.meta}>
          {storage.fileCount} downloaded file(s) · {(storage.totalBytes / 1024).toFixed(1)} KB ·{" "}
          {storage.expiredCount} expired
        </Text>
        <Text style={styles.caption}>
          Account- &amp; institute-partitioned cache. Automatically wiped on sign-out or membership switch.
        </Text>
      </View>

      {/* Published Study Resources */}
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search notes by title or subject..."
        style={styles.input}
      />
      {filtered.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Study Materials"
          heading="No matching materials"
          body="Authorized notes and PDFs for your enrolled batches appear here once published."
        />
      ) : (
        filtered.map((r) => {
          const localRec = cached.find((c) => c.resourceId === r.id);
          return (
            <View key={r.id} style={styles.card}>
              <Text style={styles.itemTitle}>{r.title}</Text>
              <Text style={styles.meta}>
                {r.subject_name} {r.chapter ? `· ${r.chapter}` : ""}
              </Text>
              <View style={styles.row}>
                {localRec ? (
                  <>
                    <Text style={styles.badgeOk}>
                      {localRec.isExpired ? "Expired — Re-sync" : "Downloaded Offline ✓"}
                    </Text>
                    <Pressable onPress={() => handleRemoveOffline(r.id)} style={styles.btnOutline}>
                      <Text style={styles.btnOutlineText}>Remove</Text>
                    </Pressable>
                  </>
                ) : r.allow_offline_download && r.current_file_summary?.is_downloadable ? (
                  <Pressable onPress={() => handleDownloadOffline(r)} style={styles.btnPrimary}>
                    <Text style={styles.btnPrimaryText}>Download Offline</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })
      )}

      {/* Homework Assignments */}
      <Text style={styles.heading}>Homework ({assignments.length})</Text>
      {assignments.map((a) => (
        <View key={a.id} style={styles.card}>
          <Text style={styles.itemTitle}>{a.title}</Text>
          <Text style={styles.meta}>
            {a.subject_name} · Due {new Date(a.due_at).toLocaleDateString()} · {a.max_marks || "Unscored"} marks
          </Text>
          {activeHwId === a.id ? (
            <View style={{ marginTop: 8, gap: 8 }}>
              <TextInput
                multiline
                value={hwDraft}
                onChangeText={setHwDraft}
                placeholder="Type your homework answer..."
                style={[styles.input, { minHeight: 72 }]}
              />
              <Pressable onPress={() => handleSubmitHw(a.id)} style={styles.btnPrimary}>
                <Text style={styles.btnPrimaryText}>Submit Homework</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setActiveHwId(a.id);
                setHwDraft("");
              }}
              style={[styles.btnOutline, { marginTop: 8, alignSelf: "flex-start" }]}
            >
              <Text style={styles.btnOutlineText}>Write / Submit Answer</Text>
            </Pressable>
          )}
        </View>
      ))}

      {/* Scheduled Examinations */}
      <Text style={styles.heading}>Examinations ({exams.length})</Text>
      {exams.map((ex) => (
        <View key={ex.id} style={styles.card}>
          <Text style={styles.itemTitle}>{ex.title}</Text>
          <Text style={styles.meta}>
            {ex.subject_name} · {ex.duration_minutes}m
            {ex.accommodation_extra_minutes > 0 ? ` (+${ex.accommodation_extra_minutes}m)` : ""} ·{" "}
            {ex.derived_window_state}
          </Text>
          <Text style={styles.caption}>
            Live server-timed assessment ({ex.student_attempts_used}/{ex.max_attempts} attempts used). Offline exam
            submission is prohibited.
          </Text>
        </View>
      ))}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 15, fontWeight: "700", color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[1] },
  sectionTitle: { fontSize: 13, fontWeight: "700", color: colors.textPrimary },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[4],
    marginBottom: spacing[2],
  },
  itemTitle: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  caption: { fontSize: 11, color: colors.textMuted, marginTop: 4 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    marginBottom: spacing[2],
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  badgeOk: { fontSize: 11, fontWeight: "600", color: colors.teal700 },
  btnPrimary: {
    backgroundColor: colors.teal700,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.sm,
  },
  btnPrimaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  btnOutline: {
    borderWidth: 1,
    borderColor: colors.borderDefault,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  btnOutlineText: { color: colors.textPrimary, fontSize: 12, fontWeight: "500" },
  errBox: {
    backgroundColor: "#FEF2F2",
    color: "#991B1B",
    padding: 10,
    borderRadius: radii.sm,
    fontSize: 12,
    marginBottom: spacing[2],
  },
  okBox: {
    backgroundColor: "#F0FDF4",
    color: "#166534",
    padding: 10,
    borderRadius: radii.sm,
    fontSize: 12,
    marginBottom: spacing[2],
  },
});
