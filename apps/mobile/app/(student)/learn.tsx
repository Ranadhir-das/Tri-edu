import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  MobileApiError,
  MobileAssignmentRow,
  MobileAttemptPayload,
  MobileOfflineManifestItem,
  MobileResourceRow,
  MobileStudentExamRow,
} from "../../src/api/client";
import { useMobileAuth, WEB_APP_ORIGIN } from "../../src/auth/AuthContext";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import {
  CachedResourceRecord,
  OfflineStorageSummary,
  PendingHomeworkOp,
  sharedResourceOfflineStore,
} from "../../src/offline/resourceOfflineStore";

type LearnTab = "MATERIALS" | "HOMEWORK" | "EXAMS";

interface LocalAns {
  selected_option_ids: string[];
  numeric_answer_text: string;
  descriptive_answer_text: string;
  marked_for_review: boolean;
  client_seq: number;
}

function fmtTimer(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function StudentLearnScreen() {
  const { me, client } = useMobileAuth();
  const [tab, setTab] = useState<LearnTab>("MATERIALS");
  const [resources, setResources] = useState<MobileResourceRow[]>([]);
  const [manifest, setManifest] = useState<MobileOfflineManifestItem[]>([]);
  const [cached, setCached] = useState<Array<CachedResourceRecord & { isExpired: boolean }>>([]);
  const [storage, setStorage] = useState<OfflineStorageSummary>({ fileCount: 0, totalBytes: 0, expiredCount: 0 });
  const [pendingHw, setPendingHw] = useState<PendingHomeworkOp[]>([]);
  const [assignments, setAssignments] = useState<MobileAssignmentRow[]>([]);
  const [exams, setExams] = useState<MobileStudentExamRow[]>([]);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [hwDraft, setHwDraft] = useState("");
  const [activeHwId, setActiveHwId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // In-App Timed Exam Runner state
  const [activeAttempt, setActiveAttempt] = useState<MobileAttemptPayload | null>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, LocalAns>>({});
  const [qIndex, setQIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [saveBadge, setSaveBadge] = useState<"Saved" | "Saving..." | "Retry">("Saved");
  const [examReceipt, setExamReceipt] = useState<{ receipt_reference: string; status: string } | null>(null);
  const [examSubmitting, setExamSubmitting] = useState(false);
  const versionRef = useRef(1);
  const seqRef = useRef(1);

  const accountId = me?.user.id ?? "";
  const instituteId = me?.active_membership?.institute_id ?? "";
  const membershipId = me?.active_membership?.id ?? "";

  const refreshCacheView = useCallback(async () => {
    if (!accountId || !instituteId || !membershipId) return;
    const [list, summary, queue] = await Promise.all([
      sharedResourceOfflineStore.listCachedResources(accountId, instituteId, membershipId),
      sharedResourceOfflineStore.getStorageSummary(accountId, instituteId, membershipId),
      sharedResourceOfflineStore.listPendingHomeworkOps(accountId, instituteId, membershipId),
    ]);
    setCached(list);
    setStorage(summary);
    setPendingHw(queue);
  }, [accountId, instituteId, membershipId]);

  const loadAll = useCallback(async () => {
    if (!client || !accountId || !instituteId || !membershipId) return;
    setError(null);
    setRefreshing(true);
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
      setError(err instanceof MobileApiError ? err.message : "Offline mode — showing locally saved study materials.");
      await refreshCacheView();
    } finally {
      setRefreshing(false);
    }
  }, [client, accountId, instituteId, membershipId, refreshCacheView]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!activeAttempt || examReceipt) return;
    const id = setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [activeAttempt, examReceipt]);

  const subjects = useMemo(() => {
    const s = new Set<string>();
    resources.forEach((r) => {
      if (r.subject_name) s.add(r.subject_name);
    });
    return ["ALL", ...Array.from(s)];
  }, [resources]);

  const filteredResources = useMemo(
    () =>
      resources.filter((r) => {
        if (subjectFilter !== "ALL" && r.subject_name !== subjectFilter) return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          r.subject_name.toLowerCase().includes(q) ||
          (r.chapter || "").toLowerCase().includes(q)
        );
      }),
    [resources, subjectFilter, search],
  );

  const handleDownloadOffline = async (res: MobileResourceRow) => {
    if (!client || !res.current_file_summary) return;
    const item = manifest.find((m) => m.resource_id === res.id);
    if (!item) {
      setError("This material is not currently entitled for offline caching.");
      return;
    }
    setError(null);
    setStatusMsg(`Downloading '${res.title}'...`);
    try {
      await sharedResourceOfflineStore.downloadAndCacheResource({
        client,
        accountId,
        instituteId,
        membershipId,
        item,
      });
      setStatusMsg(`Saved '${res.title}' offline with verified SHA-256 integrity.`);
      await refreshCacheView();
    } catch (err) {
      setStatusMsg(null);
      setError(err instanceof Error ? err.message : "Offline download failed.");
    }
  };

  const handleRemoveOffline = async (resourceId: string) => {
    await sharedResourceOfflineStore.removeCachedResource(accountId, instituteId, membershipId, resourceId);
    setStatusMsg("Removed downloaded file from device storage.");
    await refreshCacheView();
  };

  const handleOpenResource = async (res: MobileResourceRow) => {
    const target = res.external_url?.trim() || `${WEB_APP_ORIGIN}/student/learn`;
    try {
      await Linking.openURL(target);
    } catch {
      setError("Could not open material link on this device.");
    }
  };

  const handleSubmitHw = async (assignmentId: string) => {
    if (!client || !hwDraft.trim()) return;
    const idem = `mob-hw-${assignmentId}-${Date.now()}`;
    setError(null);
    try {
      await client.submitAssignment(assignmentId, { answer_text: hwDraft.trim(), idempotency_key: idem });
      setStatusMsg("Homework submitted with server receipt.");
      setActiveHwId(null);
      setHwDraft("");
      await loadAll();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 0) {
        await sharedResourceOfflineStore.enqueueHomeworkSubmission({
          accountId,
          instituteId,
          membershipId,
          assignmentId,
          answerText: hwDraft.trim(),
          idempotencyKey: idem,
        });
        setStatusMsg("Offline — homework queued safely with idempotency key for automatic sync.");
        setActiveHwId(null);
        setHwDraft("");
        await refreshCacheView();
      } else {
        setError(err instanceof Error ? err.message : "Submission failed.");
      }
    }
  };

  const handleFlushHomework = async () => {
    if (!client) return;
    const res = await sharedResourceOfflineStore.flushHomeworkQueue(client, accountId, instituteId, membershipId);
    setStatusMsg(`Synced ${res.syncedCount} queued submission(s) · ${res.remainingCount} remaining.`);
    await refreshCacheView();
  };

  // ---- In-App Timed Exam Runner handlers ----
  const handleStartExam = async (exam: MobileStudentExamRow) => {
    if (!client) return;
    setError(null);
    try {
      const started = await client.startOrResumeAttempt(exam.id);
      const detail = started.questions ? started : await client.getAttemptDetail(started.id);
      versionRef.current = detail.attempt_version || 1;
      setRemainingSec(detail.remaining_seconds || detail.effective_duration_minutes * 60);
      const map: Record<string, LocalAns> = {};
      let maxSeq = 1;
      for (const q of detail.questions || []) {
        map[q.version_item_id] = { ...q.saved_answer };
        if (q.saved_answer.client_seq > maxSeq) maxSeq = q.saved_answer.client_seq;
      }
      seqRef.current = maxSeq;
      setExamAnswers(map);
      setQIndex(0);
      setExamReceipt(null);
      setSaveBadge("Saved");
      setActiveAttempt(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start examination.");
    }
  };

  const handleUpdateExamAnswer = async (versionItemId: string, patch: Partial<LocalAns>) => {
    if (!client || !activeAttempt) return;
    seqRef.current += 1;
    const prev = examAnswers[versionItemId] || {
      selected_option_ids: [],
      numeric_answer_text: "",
      descriptive_answer_text: "",
      marked_for_review: false,
      client_seq: 0,
    };
    const next: LocalAns = { ...prev, ...patch, client_seq: seqRef.current };
    setExamAnswers((all) => ({ ...all, [versionItemId]: next }));
    setSaveBadge("Saving...");
    try {
      const res = await client.autosaveAttempt(activeAttempt.id, {
        expected_attempt_version: versionRef.current,
        client_op_id: `mob-save-${next.client_seq}-${Date.now()}`,
        answers: [{ version_item_id: versionItemId, ...next }],
      });
      versionRef.current = res.attempt_version;
      setRemainingSec(res.remaining_seconds);
      setSaveBadge("Saved");
      if (res.expired_finalized) {
        setExamReceipt({ receipt_reference: `SUB-${activeAttempt.id.slice(0, 8).toUpperCase()}`, status: "EXPIRED_FINALIZED" });
      }
    } catch {
      setSaveBadge("Retry");
    }
  };

  const handleFinalSubmitExam = async () => {
    if (!client || !activeAttempt) return;
    setExamSubmitting(true);
    try {
      const res = await client.submitAttempt(activeAttempt.id, `mob-sub-${activeAttempt.id}`);
      setExamReceipt({ receipt_reference: res.receipt_reference, status: res.status });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Exam submission failed.");
    } finally {
      setExamSubmitting(false);
    }
  };

  const currentQuestion = activeAttempt?.questions?.[qIndex] ?? null;
  const currentAns = currentQuestion
    ? examAnswers[currentQuestion.version_item_id] || {
        selected_option_ids: [],
        numeric_answer_text: "",
        descriptive_answer_text: "",
        marked_for_review: false,
        client_seq: 0,
      }
    : null;

  return (
    <MobileScreenShell
      title="Study Desk"
      subtitle="Download verified notes offline, submit homework, and take timed exams."
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      {/* Segmented Navigation */}
      <View style={styles.segmentBar}>
        {(
          [
            { key: "MATERIALS", label: `Notes (${resources.length})` },
            { key: "HOMEWORK", label: `Homework (${assignments.length})` },
            { key: "EXAMS", label: `Exams (${exams.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.segmentBtn, active ? styles.segmentBtnActive : null]}
            >
              <Text style={[styles.segmentText, active ? styles.segmentTextActive : null]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {error ? <Text style={styles.errBox}>{error}</Text> : null}
      {statusMsg ? <Text style={styles.okBox}>{statusMsg}</Text> : null}

      {/* TAB 1: STUDY MATERIALS */}
      {tab === "MATERIALS" ? (
        <>
          <View style={styles.cacheCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cacheTitle}>Protected Offline Study Vault</Text>
              <MobileStatusPill label={`${storage.fileCount} saved`} tone="pine" />
            </View>
            <Text style={styles.meta}>
              {(storage.totalBytes / 1024).toFixed(1)} KB verified via SHA-256 · Automatically wiped on logout
            </Text>
          </View>

          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search notes, chapters, or subjects..."
            placeholderTextColor={theme.inkMuted}
            style={styles.searchInput}
          />

          {subjects.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {subjects.map((sub) => {
                const active = subjectFilter === sub;
                return (
                  <TouchableOpacity
                    key={sub}
                    onPress={() => setSubjectFilter(sub)}
                    style={[styles.filterChip, active ? styles.filterChipActive : null]}
                  >
                    <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>
                      {sub === "ALL" ? "All Subjects" : sub}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          {filteredResources.length === 0 ? (
            <MobileEmptyCard
              gateLabel="Study Materials"
              heading="No matching materials"
              body="Published subject notes, worksheets, and study PDFs for your enrolled batches appear here."
            />
          ) : (
            filteredResources.map((r) => {
              const localRec = cached.find((c) => c.resourceId === r.id);
              const sizeKb = r.current_file_summary
                ? `${(r.current_file_summary.file_size_bytes / 1024).toFixed(1)} KB`
                : null;
              return (
                <View key={r.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.subjectKicker}>{r.subject_name.toUpperCase()}</Text>
                    <MobileStatusPill
                      label={localRec ? (localRec.isExpired ? "EXPIRED" : "OFFLINE READY") : r.resource_type}
                      tone={localRec && !localRec.isExpired ? "pine" : "neutral"}
                    />
                  </View>
                  <Text style={styles.itemTitle}>{r.title}</Text>
                  <Text style={styles.meta}>
                    {r.chapter ? `Chapter: ${r.chapter}` : "Course Study Material"}
                    {sizeKb ? ` · ${sizeKb}` : ""}
                  </Text>
                  {r.description ? <Text style={styles.desc}>{r.description}</Text> : null}
                  <View style={styles.actionRow}>
                    {localRec ? (
                      <>
                        <MobileActionButton
                          label="Open Material"
                          compact
                          onPress={() => handleOpenResource(r)}
                        />
                        <MobileActionButton
                          label="Remove"
                          variant="secondary"
                          compact
                          onPress={() => handleRemoveOffline(r.id)}
                        />
                      </>
                    ) : r.allow_offline_download && r.current_file_summary?.is_downloadable ? (
                      <>
                        <MobileActionButton
                          label="Download Offline"
                          compact
                          onPress={() => handleDownloadOffline(r)}
                        />
                        <MobileActionButton
                          label="Open"
                          variant="secondary"
                          compact
                          onPress={() => handleOpenResource(r)}
                        />
                      </>
                    ) : (
                      <MobileActionButton
                        label="Open Resource ↗"
                        variant="secondary"
                        compact
                        onPress={() => handleOpenResource(r)}
                      />
                    )}
                  </View>
                </View>
              );
            })
          )}
        </>
      ) : null}

      {/* TAB 2: HOMEWORK */}
      {tab === "HOMEWORK" ? (
        <>
          {pendingHw.length > 0 ? (
            <View style={styles.queueCard}>
              <Text style={styles.queueTitle}>
                {pendingHw.length} Homework Submission(s) Waiting to Sync
              </Text>
              <MobileActionButton
                label="Sync Queued Homework Now"
                variant="terracotta"
                compact
                onPress={handleFlushHomework}
              />
            </View>
          ) : null}

          {assignments.length === 0 ? (
            <MobileEmptyCard
              gateLabel="Homework"
              heading="All caught up on homework"
              body="Published assignments from your teachers will appear here with due dates and submission status."
            />
          ) : (
            assignments.map((a) => (
              <View key={a.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.subjectKicker}>{a.subject_name.toUpperCase()}</Text>
                  <MobileStatusPill label={a.status} tone={a.status === "PUBLISHED" ? "pine" : "neutral"} />
                </View>
                <Text style={styles.itemTitle}>{a.title}</Text>
                <Text style={styles.meta}>
                  Due {new Date(a.due_at).toLocaleDateString()} ·{" "}
                  {a.max_marks ? `${a.max_marks} marks` : "Practice"}
                </Text>
                {activeHwId === a.id ? (
                  <View style={{ gap: 10, marginTop: 4 }}>
                    <TextInput
                      multiline
                      value={hwDraft}
                      onChangeText={setHwDraft}
                      placeholder="Write your clear step-by-step homework answer..."
                      placeholderTextColor={theme.inkMuted}
                      style={[styles.searchInput, { minHeight: 92, textAlignVertical: "top" }]}
                    />
                    <View style={styles.actionRow}>
                      <MobileActionButton
                        label="Submit Homework"
                        compact
                        onPress={() => handleSubmitHw(a.id)}
                      />
                      <MobileActionButton
                        label="Cancel"
                        variant="secondary"
                        compact
                        onPress={() => setActiveHwId(null)}
                      />
                    </View>
                  </View>
                ) : (
                  <MobileActionButton
                    label="Write / Submit Answer"
                    variant="secondary"
                    compact
                    onPress={() => {
                      setActiveHwId(a.id);
                      setHwDraft("");
                    }}
                  />
                )}
              </View>
            ))
          )}
        </>
      ) : null}

      {/* TAB 3: TIMED EXAMINATIONS */}
      {tab === "EXAMS" ? (
        exams.length === 0 ? (
          <MobileEmptyCard
            gateLabel="Examinations"
            heading="No examinations scheduled"
            body="Published class tests, chapter quizzes, and formal timed assessments appear here."
          />
        ) : (
          exams.map((ex) => {
            const canStart =
              ex.derived_window_state === "OPEN" &&
              (Boolean(ex.active_attempt_id) || ex.student_attempts_used < ex.max_attempts);
            return (
              <View key={ex.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.subjectKicker}>{ex.subject_name.toUpperCase()}</Text>
                  <MobileStatusPill
                    label={ex.derived_window_state}
                    tone={ex.derived_window_state === "OPEN" ? "terracotta" : "neutral"}
                  />
                </View>
                <Text style={styles.itemTitle}>{ex.title}</Text>
                <Text style={styles.meta}>
                  {ex.duration_minutes} min
                  {ex.accommodation_extra_minutes > 0 ? ` (+${ex.accommodation_extra_minutes}m)` : ""} ·{" "}
                  {ex.question_count} questions · Max {ex.max_marks} marks
                </Text>
                <Text style={styles.caption}>
                  Attempts used: {ex.student_attempts_used}/{ex.max_attempts} · Server-clock verified
                </Text>
                {canStart ? (
                  <MobileActionButton
                    label={ex.active_attempt_id ? "Resume Timed Exam →" : "Start Timed Exam →"}
                    onPress={() => handleStartExam(ex)}
                  />
                ) : null}
              </View>
            );
          })
        )
      ) : null}

      {/* IN-APP TIMED EXAM RUNNER MODAL */}
      <Modal
        visible={Boolean(activeAttempt)}
        animationType="slide"
        onRequestClose={() => {
          if (examReceipt) setActiveAttempt(null);
        }}
      >
        <SafeAreaView style={styles.modalSafe}>
          {activeAttempt ? (
            examReceipt ? (
              <View style={styles.receiptWrap}>
                <View style={styles.card}>
                  <MobileStatusPill label={examReceipt.status} tone="pine" />
                  <Text style={styles.examModalTitle}>Submission Locked</Text>
                  <Text style={styles.itemTitle}>{activeAttempt.exam_title}</Text>
                  <Text style={styles.receiptRef}>Receipt: {examReceipt.receipt_reference}</Text>
                  <Text style={styles.desc}>
                    Your answers have been safely recorded on the server. Marks and feedback will appear in Results
                    once officially published.
                  </Text>
                  <MobileActionButton
                    label="Done — Back to Study Desk"
                    onPress={() => {
                      setActiveAttempt(null);
                      setExamReceipt(null);
                    }}
                  />
                </View>
              </View>
            ) : currentQuestion && currentAns ? (
              <>
                <View style={styles.examHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.examHeaderTitle} numberOfLines={1}>
                      {activeAttempt.exam_title}
                    </Text>
                    <Text style={styles.examHeaderSub}>
                      Q{qIndex + 1}/{activeAttempt.questions.length} · Autosave: {saveBadge}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.timerPill,
                      remainingSec < 300 ? { backgroundColor: theme.danger } : null,
                    ]}
                  >
                    <Text style={styles.timerText}>{fmtTimer(remainingSec)}</Text>
                  </View>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.qNavStrip}
                  contentContainerStyle={{ gap: 7, paddingHorizontal: 16, alignItems: "center" }}
                >
                  {activeAttempt.questions.map((q, idx) => {
                    const a = examAnswers[q.version_item_id];
                    const answered =
                      Boolean(a?.selected_option_ids.length) ||
                      Boolean(a?.numeric_answer_text.trim()) ||
                      Boolean(a?.descriptive_answer_text.trim());
                    return (
                      <TouchableOpacity
                        key={q.version_item_id}
                        onPress={() => setQIndex(idx)}
                        style={[
                          styles.qPill,
                          idx === qIndex
                            ? styles.qPillActive
                            : answered
                              ? styles.qPillAnswered
                              : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.qPillText,
                            idx === qIndex ? { color: "#FFFFFF" } : answered ? { color: theme.pine } : null,
                          ]}
                        >
                          {idx + 1}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <ScrollView contentContainerStyle={styles.examBody}>
                  <View style={styles.rowBetween}>
                    <MobileStatusPill label={currentQuestion.question_type} tone="pine" />
                    <Text style={styles.meta}>+{currentQuestion.marks} marks</Text>
                  </View>
                  <Text style={styles.promptText}>{currentQuestion.prompt_text}</Text>

                  {currentQuestion.question_type === "SINGLE_CHOICE" ||
                  currentQuestion.question_type === "TRUE_FALSE" ? (
                    <View style={{ gap: 10 }}>
                      {currentQuestion.options.map((opt) => {
                        const sel = currentAns.selected_option_ids.includes(opt.id);
                        return (
                          <TouchableOpacity
                            key={opt.id}
                            onPress={() =>
                              handleUpdateExamAnswer(currentQuestion.version_item_id, {
                                selected_option_ids: [opt.id],
                              })
                            }
                            style={[styles.optionBtn, sel ? styles.optionBtnSelected : null]}
                          >
                            <View style={[styles.radioDot, sel ? styles.radioDotSelected : null]} />
                            <Text style={styles.optionText}>{opt.text}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}

                  {currentQuestion.question_type === "MULTI_SELECT" ? (
                    <View style={{ gap: 10 }}>
                      {currentQuestion.options.map((opt) => {
                        const sel = currentAns.selected_option_ids.includes(opt.id);
                        return (
                          <TouchableOpacity
                            key={opt.id}
                            onPress={() => {
                              const next = sel
                                ? currentAns.selected_option_ids.filter((id) => id !== opt.id)
                                : [...currentAns.selected_option_ids, opt.id];
                              void handleUpdateExamAnswer(currentQuestion.version_item_id, {
                                selected_option_ids: next,
                              });
                            }}
                            style={[styles.optionBtn, sel ? styles.optionBtnSelected : null]}
                          >
                            <Text style={{ fontWeight: "800", color: sel ? theme.pine : theme.inkMuted }}>
                              {sel ? "☑" : "☐"}
                            </Text>
                            <Text style={styles.optionText}>{opt.text}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}

                  {currentQuestion.question_type === "NUMERIC" ? (
                    <TextInput
                      keyboardType="decimal-pad"
                      value={currentAns.numeric_answer_text}
                      onChangeText={(txt) =>
                        void handleUpdateExamAnswer(currentQuestion.version_item_id, {
                          numeric_answer_text: txt,
                        })
                      }
                      placeholder="Enter numerical answer..."
                      placeholderTextColor={theme.inkMuted}
                      style={styles.searchInput}
                    />
                  ) : null}

                  {currentQuestion.question_type.includes("DESCRIPTIVE") ? (
                    <TextInput
                      multiline
                      value={currentAns.descriptive_answer_text}
                      onChangeText={(txt) =>
                        void handleUpdateExamAnswer(currentQuestion.version_item_id, {
                          descriptive_answer_text: txt,
                        })
                      }
                      placeholder="Write your clear response..."
                      placeholderTextColor={theme.inkMuted}
                      style={[styles.searchInput, { minHeight: 130, textAlignVertical: "top" }]}
                    />
                  ) : null}
                </ScrollView>

                <View style={styles.examFooter}>
                  <MobileActionButton
                    label="← Prev"
                    variant="secondary"
                    compact
                    disabled={qIndex === 0}
                    onPress={() => setQIndex((i) => Math.max(0, i - 1))}
                  />
                  {qIndex < activeAttempt.questions.length - 1 ? (
                    <MobileActionButton
                      label="Next →"
                      compact
                      onPress={() => setQIndex((i) => Math.min(activeAttempt.questions.length - 1, i + 1))}
                    />
                  ) : null}
                  <MobileActionButton
                    label={examSubmitting ? "Submitting..." : "Submit Exam"}
                    variant="terracotta"
                    compact
                    disabled={examSubmitting}
                    onPress={handleFinalSubmitExam}
                  />
                </View>
              </>
            ) : null
          ) : null}
        </SafeAreaView>
      </Modal>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  segmentBar: {
    flexDirection: "row",
    backgroundColor: theme.linen,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 4,
  },
  segmentBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  segmentBtnActive: { backgroundColor: theme.pine },
  segmentText: { fontSize: 12, fontWeight: "700", color: theme.inkSecondary },
  segmentTextActive: { color: "#FFFFFF" },

  cacheCard: {
    backgroundColor: theme.pineSoft,
    borderWidth: 1,
    borderColor: theme.pineBorder,
    borderRadius: 14,
    padding: 14,
    gap: 5,
  },
  cacheTitle: { fontSize: 13.5, fontWeight: "700", color: theme.pine },
  queueCard: {
    backgroundColor: theme.terracottaSoft,
    borderWidth: 1,
    borderColor: theme.terracottaBorder,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  queueTitle: { fontSize: 13, fontWeight: "700", color: theme.terracotta },

  searchInput: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: theme.ink,
  },
  chipRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: theme.pine, borderColor: theme.pine },
  filterChipText: { fontSize: 12, fontWeight: "700", color: theme.inkSecondary },
  filterChipTextActive: { color: "#FFFFFF" },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 15,
    padding: 16,
    gap: 8,
    elevation: 1,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subjectKicker: { fontSize: 10.5, fontWeight: "800", color: theme.pine, letterSpacing: 1 },
  itemTitle: { fontSize: 15.5, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 12.5, color: theme.inkSecondary },
  desc: { fontSize: 13, color: theme.inkSecondary, lineHeight: 19 },
  caption: { fontSize: 11.5, color: theme.inkMuted },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  errBox: {
    backgroundColor: theme.dangerSoft,
    color: theme.danger,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    padding: 11,
    borderRadius: 10,
    fontSize: 12.5,
  },
  okBox: {
    backgroundColor: theme.successSoft,
    color: theme.success,
    borderWidth: 1,
    borderColor: theme.successBorder,
    padding: 11,
    borderRadius: 10,
    fontSize: 12.5,
  },

  modalSafe: {
    flex: 1,
    backgroundColor: theme.canvas,
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0,
  },
  receiptWrap: { flex: 1, justifyContent: "center", padding: 20 },
  examModalTitle: { fontSize: 20, fontWeight: "800", color: theme.pine },
  receiptRef: { fontSize: 15, fontWeight: "800", color: theme.ink },
  examHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  examHeaderTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  examHeaderSub: { fontSize: 12, color: theme.inkSecondary, marginTop: 2 },
  timerPill: {
    backgroundColor: theme.pine,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  timerText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  qNavStrip: {
    maxHeight: 54,
    backgroundColor: theme.linen,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  qPill: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    backgroundColor: theme.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  qPillActive: { backgroundColor: theme.pine, borderColor: theme.pine },
  qPillAnswered: { backgroundColor: theme.pineSoft, borderColor: theme.pineBorder },
  qPillText: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  examBody: { padding: 18, gap: 16 },
  promptText: { fontSize: 16, lineHeight: 24, color: theme.ink, fontWeight: "500" },
  optionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 12,
    padding: 14,
  },
  optionBtnSelected: { borderColor: theme.pine, backgroundColor: theme.pineSoft },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 99,
    borderWidth: 2,
    borderColor: theme.inkMuted,
  },
  radioDotSelected: { borderColor: theme.pine, backgroundColor: theme.pine },
  optionText: { flex: 1, fontSize: 14.5, color: theme.ink, lineHeight: 20 },
  examFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
});
