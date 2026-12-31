import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  MobileApiError,
  MobileAssignmentRow,
  MobileAttemptPayload,
  MobileOfflineManifestItem,
  MobileResourceRow,
  MobileStudentExamRow,
} from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { InAppStudyReaderModal } from "../../src/components/InAppStudyReaderModal";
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
  const insets = useSafeAreaInsets();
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
  const [readerResource, setReaderResource] = useState<MobileResourceRow | null>(null);

  // Timed Exam Modal state
  const [activeAttempt, setActiveAttempt] = useState<MobileAttemptPayload | null>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, LocalAns>>({});
  const [qIndex, setQIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [saveBadge, setSaveBadge] = useState<"Saved" | "Saving" | "Retry">("Saved");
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
      setError(err instanceof MobileApiError ? err.message : "Offline mode — showing saved materials.");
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
      setError("Offline download is not enabled for this item.");
      return;
    }
    setError(null);
    setStatusMsg(`Saving "${res.title}"...`);
    try {
      await sharedResourceOfflineStore.downloadAndCacheResource({
        client,
        accountId,
        instituteId,
        membershipId,
        item,
      });
      setStatusMsg(`Saved "${res.title}" for offline reading.`);
      await refreshCacheView();
    } catch (err) {
      setStatusMsg(null);
      setError(err instanceof Error ? err.message : "Download failed.");
    }
  };

  const handleRemoveOffline = async (resourceId: string) => {
    await sharedResourceOfflineStore.removeCachedResource(accountId, instituteId, membershipId, resourceId);
    setStatusMsg("Removed offline copy.");
    await refreshCacheView();
  };

  const handleOpenResource = (res: MobileResourceRow) => {
    setError(null);
    setReaderResource(res);
  };

  const handleSubmitHw = async (assignmentId: string) => {
    if (!client || !hwDraft.trim()) return;
    const idem = `mob-hw-${assignmentId}-${Date.now()}`;
    setError(null);
    try {
      await client.submitAssignment(assignmentId, { answer_text: hwDraft.trim(), idempotency_key: idem });
      setStatusMsg("Homework submitted.");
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
        setStatusMsg("Saved offline — will sync once you reconnect.");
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
    setStatusMsg(`Synced ${res.syncedCount} submission(s).`);
    await refreshCacheView();
  };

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
      setError(err instanceof Error ? err.message : "Could not open exam.");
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
    setSaveBadge("Saving");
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
        setExamReceipt({
          receipt_reference: `SUB-${activeAttempt.id.slice(0, 8).toUpperCase()}`,
          status: "SUBMITTED",
        });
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
      setError(err instanceof Error ? err.message : "Submission failed.");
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
      title="Study"
      subtitle="Notes, homework, and timed exams"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      {/* Clean Tab Selector */}
      <View style={styles.tabStrip}>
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
              style={[styles.tabBtn, active ? styles.tabBtnActive : null]}
            >
              <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {error ? (
        <View style={styles.errBanner}>
          <Ionicons name="alert-circle" size={15} color={theme.live} />
          <Text style={styles.errText}>{error}</Text>
        </View>
      ) : null}
      {statusMsg ? (
        <View style={styles.okBanner}>
          <Ionicons name="checkmark-circle" size={15} color={theme.success} />
          <Text style={styles.okText}>{statusMsg}</Text>
        </View>
      ) : null}

      {/* TAB 1: NOTES & STUDY MATERIALS */}
      {tab === "MATERIALS" ? (
        <>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={16} color={theme.inkMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search notes or chapters..."
              placeholderTextColor="#9CA3AF"
              style={styles.searchInput}
            />
            {storage.fileCount > 0 ? (
              <View style={styles.savedChip}>
                <Ionicons name="cloud-done" size={12} color={theme.success} />
                <Text style={styles.savedChipText}>{storage.fileCount}</Text>
              </View>
            ) : null}
          </View>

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
                      {sub === "ALL" ? "All" : sub}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          {filteredResources.length === 0 ? (
            <MobileEmptyCard
              icon="document-text"
              gateLabel="Study Notes"
              heading="No notes found"
              body="Published PDFs, worksheets, and study guides appear here."
            />
          ) : (
            <View style={styles.listGroup}>
              {filteredResources.map((r, idx) => {
                const localRec = cached.find((c) => c.resourceId === r.id);
                const sizeKb = r.current_file_summary
                  ? `${(r.current_file_summary.file_size_bytes / 1024).toFixed(0)} KB`
                  : null;
                return (
                  <View key={r.id} style={[styles.itemRow, idx > 0 ? styles.rowDivider : null]}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => handleOpenResource(r)}
                      style={styles.itemIcon}
                    >
                      <Ionicons name="document-text" size={18} color={theme.primary} />
                    </TouchableOpacity>
                    <View style={styles.itemBody}>
                      <TouchableOpacity activeOpacity={0.7} onPress={() => handleOpenResource(r)}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.subjectLabel}>{r.subject_name}</Text>
                          {localRec && !localRec.isExpired ? (
                            <MobileStatusPill label="Saved" tone="success" />
                          ) : null}
                        </View>
                        <Text style={styles.itemTitle}>{r.title}</Text>
                        <Text style={styles.meta}>
                          {r.chapter || r.resource_type}
                          {sizeKb ? ` · ${sizeKb}` : ""}
                        </Text>
                      </TouchableOpacity>

                      <View style={styles.actionRow}>
                        <MobileActionButton
                          label="Open"
                          variant="secondary"
                          icon="open"
                          compact
                          onPress={() => handleOpenResource(r)}
                        />
                        {localRec ? (
                          <MobileActionButton
                            label="Remove"
                            variant="secondary"
                            icon="trash"
                            compact
                            onPress={() => handleRemoveOffline(r.id)}
                          />
                        ) : r.allow_offline_download && r.current_file_summary?.is_downloadable ? (
                          <MobileActionButton
                            label="Save Offline"
                            icon="download"
                            compact
                            onPress={() => handleDownloadOffline(r)}
                          />
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </>
      ) : null}

      {/* TAB 2: HOMEWORK */}
      {tab === "HOMEWORK" ? (
        <>
          {pendingHw.length > 0 ? (
            <View style={styles.syncCard}>
              <Text style={styles.syncText}>
                {pendingHw.length} offline submission(s) pending sync
              </Text>
              <MobileActionButton
                label="Sync Now"
                icon="cloud-upload"
                compact
                onPress={handleFlushHomework}
              />
            </View>
          ) : null}

          {assignments.length === 0 ? (
            <MobileEmptyCard
              icon="create"
              gateLabel="Homework"
              heading="No pending homework"
              body="Assignments from your teachers appear here with due dates."
            />
          ) : (
            assignments.map((a) => (
              <View key={a.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.subjectLabel}>{a.subject_name}</Text>
                  <MobileStatusPill label={a.status} tone={a.status === "PUBLISHED" ? "primary" : "neutral"} />
                </View>
                <Text style={styles.itemTitle}>{a.title}</Text>
                <Text style={styles.meta}>
                  Due {new Date(a.due_at).toLocaleDateString()} ·{" "}
                  {a.max_marks ? `${a.max_marks} marks` : "Practice"}
                </Text>

                {activeHwId === a.id ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <TextInput
                      multiline
                      value={hwDraft}
                      onChangeText={setHwDraft}
                      placeholder="Write your answer..."
                      placeholderTextColor="#9CA3AF"
                      style={styles.textArea}
                    />
                    <View style={styles.actionRow}>
                      <MobileActionButton
                        label="Submit"
                        icon="send"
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
                  <View style={{ marginTop: 4, alignSelf: "flex-start" }}>
                    <MobileActionButton
                      label="Write Answer"
                      variant="secondary"
                      icon="create"
                      compact
                      onPress={() => {
                        setActiveHwId(a.id);
                        setHwDraft("");
                      }}
                    />
                  </View>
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
            icon="clipboard"
            gateLabel="Exams"
            heading="No exams scheduled"
            body="Quizzes, chapter tests, and timed examinations appear here."
          />
        ) : (
          exams.map((ex) => {
            const canStart =
              ex.derived_window_state === "OPEN" &&
              (Boolean(ex.active_attempt_id) || ex.student_attempts_used < ex.max_attempts);
            return (
              <View key={ex.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.subjectLabel}>{ex.subject_name}</Text>
                  <MobileStatusPill
                    label={ex.derived_window_state}
                    tone={ex.derived_window_state === "OPEN" ? "success" : "neutral"}
                  />
                </View>
                <Text style={styles.itemTitle}>{ex.title}</Text>
                <View style={styles.examMetaRow}>
                  <View style={styles.metaChip}>
                    <Ionicons name="time" size={13} color={theme.inkMuted} />
                    <Text style={styles.meta}>
                      {ex.duration_minutes}m
                      {ex.accommodation_extra_minutes > 0 ? ` +${ex.accommodation_extra_minutes}m` : ""}
                    </Text>
                  </View>
                  <View style={styles.metaChip}>
                    <Ionicons name="list" size={13} color={theme.inkMuted} />
                    <Text style={styles.meta}>{ex.question_count} Qs</Text>
                  </View>
                  <View style={styles.metaChip}>
                    <Ionicons name="ribbon" size={13} color={theme.inkMuted} />
                    <Text style={styles.meta}>{ex.max_marks} marks</Text>
                  </View>
                </View>
                <Text style={styles.caption}>
                  Attempts: {ex.student_attempts_used}/{ex.max_attempts}
                </Text>
                {canStart ? (
                  <View style={{ marginTop: 4, alignSelf: "flex-start" }}>
                    <MobileActionButton
                      label={ex.active_attempt_id ? "Resume Exam" : "Start Exam"}
                      icon="play"
                      compact
                      onPress={() => handleStartExam(ex)}
                    />
                  </View>
                ) : null}
              </View>
            );
          })
        )
      ) : null}

      {/* IN-APP PDF & STUDY MATERIAL READER (NO BROWSER REDIRECT) */}
      <InAppStudyReaderModal
        visible={Boolean(readerResource)}
        resource={readerResource}
        cachedRecord={
          readerResource ? cached.find((c) => c.resourceId === readerResource.id) ?? null : null
        }
        client={client}
        onClose={() => setReaderResource(null)}
      />

      {/* FULL-SCREEN DISTRACTION-FREE EXAM RUNNER */}
      <Modal
        visible={Boolean(activeAttempt)}
        animationType="slide"
        onRequestClose={() => {
          if (examReceipt) setActiveAttempt(null);
        }}
      >
        <View style={[styles.modalRoot, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          {activeAttempt ? (
            examReceipt ? (
              <View style={styles.receiptWrap}>
                <View style={styles.receiptCard}>
                  <View style={styles.receiptIcon}>
                    <Ionicons name="checkmark-circle" size={32} color={theme.success} />
                  </View>
                  <Text style={styles.receiptTitle}>Exam Submitted</Text>
                  <Text style={styles.itemTitle}>{activeAttempt.exam_title}</Text>
                  <Text style={styles.receiptCode}>Receipt: {examReceipt.receipt_reference}</Text>
                  <Text style={styles.receiptNote}>
                    Your responses are saved. Marks will appear in Results once published.
                  </Text>
                  <View style={{ width: "100%", marginTop: 8 }}>
                    <MobileActionButton
                      label="Back to Study"
                      onPress={() => {
                        setActiveAttempt(null);
                        setExamReceipt(null);
                      }}
                    />
                  </View>
                </View>
              </View>
            ) : currentQuestion && currentAns ? (
              <>
                <View style={styles.examHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.examHeaderTitle} numberOfLines={1}>
                      {activeAttempt.exam_title}
                    </Text>
                    <Text style={styles.meta}>
                      Question {qIndex + 1} of {activeAttempt.questions.length} · {saveBadge}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.timerPill,
                      remainingSec < 300 ? { backgroundColor: theme.live } : null,
                    ]}
                  >
                    <Ionicons name="time" size={14} color="#FFFFFF" />
                    <Text style={styles.timerText}>{fmtTimer(remainingSec)}</Text>
                  </View>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.qNavStrip}
                  contentContainerStyle={{ gap: 6, paddingHorizontal: 16, alignItems: "center" }}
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
                            idx === qIndex
                              ? { color: "#FFFFFF" }
                              : answered
                                ? { color: theme.primary }
                                : null,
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
                    <MobileStatusPill label={currentQuestion.question_type.replace(/_/g, " ")} tone="primary" />
                    <Text style={styles.meta}>+{currentQuestion.marks} marks</Text>
                  </View>
                  <Text style={styles.promptText}>{currentQuestion.prompt_text}</Text>

                  {currentQuestion.question_type === "SINGLE_CHOICE" ||
                  currentQuestion.question_type === "TRUE_FALSE" ? (
                    <View style={{ gap: 8 }}>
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
                            <Ionicons
                              name={sel ? "radio-button-on" : "radio-button-off"}
                              size={19}
                              color={sel ? theme.primary : theme.inkMuted}
                            />
                            <Text style={styles.optionText}>{opt.text}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}

                  {currentQuestion.question_type === "MULTI_SELECT" ? (
                    <View style={{ gap: 8 }}>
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
                            <Ionicons
                              name={sel ? "checkbox" : "square-outline"}
                              size={19}
                              color={sel ? theme.primary : theme.inkMuted}
                            />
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
                      placeholder="Enter numeric value..."
                      placeholderTextColor="#9CA3AF"
                      style={styles.numInput}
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
                      placeholder="Write your response..."
                      placeholderTextColor="#9CA3AF"
                      style={[styles.textArea, { minHeight: 130 }]}
                    />
                  ) : null}
                </ScrollView>

                <View style={styles.examFooter}>
                  <MobileActionButton
                    label="Prev"
                    variant="secondary"
                    icon="chevron-back"
                    compact
                    disabled={qIndex === 0}
                    onPress={() => setQIndex((i) => Math.max(0, i - 1))}
                  />
                  {qIndex < activeAttempt.questions.length - 1 ? (
                    <MobileActionButton
                      label="Next"
                      icon="chevron-forward"
                      compact
                      onPress={() => setQIndex((i) => Math.min(activeAttempt.questions.length - 1, i + 1))}
                    />
                  ) : null}
                  <MobileActionButton
                    label={examSubmitting ? "Submitting..." : "Submit"}
                    variant="live"
                    icon="checkmark-done"
                    compact
                    disabled={examSubmitting}
                    onPress={handleFinalSubmitExam}
                  />
                </View>
              </>
            ) : null
          ) : null}
        </View>
      </Modal>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  tabStrip: {
    flexDirection: "row",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  tabBtn: { flex: 1, height: 34, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  tabBtnActive: { backgroundColor: theme.primarySoft },
  tabLabel: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  tabLabelActive: { color: theme.primary, fontWeight: "700" },

  okBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 10,
    padding: 10,
  },
  okText: { flex: 1, color: theme.success, fontSize: 12, fontWeight: "500" },
  errBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.liveSoft,
    borderWidth: 1,
    borderColor: theme.liveBorder,
    borderRadius: 10,
    padding: 10,
  },
  errText: { flex: 1, color: theme.live, fontSize: 12, fontWeight: "500" },

  searchBar: {
    height: 42,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: theme.ink },
  savedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.successSoft,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  savedChipText: { fontSize: 11, fontWeight: "700", color: theme.success },

  chipRow: { gap: 7, paddingVertical: 1 },
  filterChip: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  filterChipText: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  filterChipTextActive: { color: "#FFFFFF" },

  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  itemRow: { flexDirection: "row", padding: 13, gap: 11, alignItems: "flex-start" },
  itemIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  itemBody: { flex: 1, gap: 3 },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  syncCard: {
    backgroundColor: theme.warningSoft,
    borderWidth: 1,
    borderColor: theme.warningBorder,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  syncText: { flex: 1, fontSize: 12.5, fontWeight: "600", color: theme.warning },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subjectLabel: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
  itemTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
  caption: { fontSize: 11.5, color: theme.inkMuted },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 6 },
  examMetaRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 2 },
  metaChip: { flexDirection: "row", alignItems: "center", gap: 4 },
  textArea: {
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 9,
    padding: 11,
    minHeight: 88,
    fontSize: 13.5,
    color: theme.ink,
    textAlignVertical: "top",
  },
  numInput: {
    height: 44,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 9,
    paddingHorizontal: 12,
    fontSize: 15,
    color: theme.ink,
  },

  modalRoot: { flex: 1, backgroundColor: theme.bg },
  receiptWrap: { flex: 1, justifyContent: "center", padding: 20 },
  receiptCard: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    padding: 22,
    alignItems: "center",
    gap: 8,
  },
  receiptIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.successSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  receiptTitle: { fontSize: 18, fontWeight: "800", color: theme.ink },
  receiptCode: { fontSize: 13.5, fontWeight: "700", color: theme.primary },
  receiptNote: { fontSize: 12.5, color: theme.inkSecondary, textAlign: "center", lineHeight: 18 },
  examHeader: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 16,
    gap: 10,
  },
  examHeaderTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  timerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.primary,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  timerText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  qNavStrip: {
    maxHeight: 48,
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  qPill: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  qPillActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  qPillAnswered: { backgroundColor: theme.primarySoft, borderColor: theme.primaryBorder },
  qPillText: { fontSize: 12, fontWeight: "700", color: theme.ink },
  examBody: { padding: 16, gap: 14 },
  promptText: { fontSize: 15.5, lineHeight: 23, color: theme.ink, fontWeight: "500" },
  optionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 13,
  },
  optionBtnSelected: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  optionText: { flex: 1, fontSize: 14, color: theme.ink, lineHeight: 20 },
  examFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
});
