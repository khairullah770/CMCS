"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  History,
  Layers,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { Role, User } from "../../lib/types";
import {
  OPERATIONAL_TASK_STATUSES,
  OPERATIONAL_TASK_TYPES,
  OperationalTask,
  OperationalTaskStatus,
  OperationalTaskType,
} from "../../lib/tasks-types";
import {
  buildTaskActorHeaders,
  emitTasksUpdatedSignal,
  formatTaskBytes,
  formatTaskDate,
  formatTaskTimestamp,
  readTaskAttachmentFile,
  TaskAttachmentDraft,
  taskStatusSlug,
} from "../../lib/task-client";
import { safeParseJson } from "../../lib/safe-json";
import { PageHeader } from "../common/PageHeader";

type DetailTab = "work" | "comments" | "history";

export function EmployeeTasksWorkspace({
  user,
  role,
  onNotify,
  initialTaskId,
  onClearInitialTask,
  eyebrow = "WORKSPACE / MY TASKS",
  title = "My Assigned Tasks",
  copy = "View operational tasks assigned to you, acknowledge assignments, update progress, upload deliverables, and submit for HOO review.",
}: {
  user: User;
  role: Role;
  onNotify: (message: string) => void;
  initialTaskId?: string | null;
  onClearInitialTask?: () => void;
  eyebrow?: string;
  title?: string;
  copy?: string;
}) {
  const [tasks, setTasks] = useState<OperationalTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<OperationalTaskStatus | "All">("All");
  const [typeFilter, setTypeFilter] = useState<OperationalTaskType | "All">("All");

  const [selectedTask, setSelectedTask] = useState<OperationalTask | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("work");
  const [progressDraft, setProgressDraft] = useState(0);
  const [progressNote, setProgressNote] = useState("");
  const [submitNote, setSubmitNote] = useState("");
  const [deliverableDraft, setDeliverableDraft] = useState<TaskAttachmentDraft | null>(null);
  const [deliverableNotes, setDeliverableNotes] = useState("");
  const [newComment, setNewComment] = useState("");

  const actorHeaders = useMemo(
    () => buildTaskActorHeaders(user, role),
    [user, role],
  );

  const loadMyTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tasks", {
        cache: "no-store",
        headers: actorHeaders,
      });
      const json = await safeParseJson<{
        success?: boolean;
        data?: { tasks?: OperationalTask[] };
      }>(res);
      if (json?.success && json.data) {
        const loaded = json.data.tasks ?? [];
        setTasks(loaded);
        setSelectedTask((prev) => {
          if (!prev) return null;
          const updated = loaded.find((t) => t.id === prev.id) ?? null;
          if (updated) {
            setProgressDraft(updated.progress);
          }
          return updated;
        });
      }
    } catch {
      onNotify("Could not load your assigned tasks.");
    } finally {
      setLoading(false);
    }
  }, [actorHeaders, onNotify]);

  useEffect(() => {
    void loadMyTasks();
  }, [loadMyTasks]);

  useEffect(() => {
    if (!initialTaskId || !tasks.length) return;
    const match = tasks.find((t) => t.id === initialTaskId);
    if (match) {
      setSelectedTask(match);
      setProgressDraft(match.progress);
      setDetailTab("work");
      onClearInitialTask?.();
    }
  }, [initialTaskId, tasks, onClearInitialTask]);

  const myAssigneeRecord = (task: OperationalTask) =>
    task.assignees.find(
      (a) =>
        a.employeeId.toLowerCase() === user.employeeId.toLowerCase() ||
        a.email.toLowerCase() === user.email.toLowerCase() ||
        a.name.toLowerCase() === user.name.toLowerCase(),
    );

  const todayIso = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const total = tasks.length;
    const unacknowledged = tasks.filter(
      (t) =>
        t.status !== "Completed" &&
        t.status !== "Rejected" &&
        !myAssigneeRecord(t)?.acknowledgedAt,
    ).length;
    const active = tasks.filter(
      (t) => t.status === "Pending" || t.status === "In Progress",
    ).length;
    const reviewCycle = tasks.filter(
      (t) => t.status === "Under Review" || t.status === "Changes Requested",
    ).length;
    const completed = tasks.filter((t) => t.status === "Completed").length;
    return { total, unacknowledged, active, reviewCycle, completed };
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== "All" && t.status !== statusFilter) return false;
      if (typeFilter !== "All" && t.taskType !== typeFilter) return false;
      if (!q) return true;
      return `${t.id} ${t.title} ${t.department} ${t.taskType} ${t.customTypeLabel ?? ""} ${t.projectName ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [tasks, query, statusFilter, typeFilter]);

  function openTask(task: OperationalTask) {
    setSelectedTask(task);
    setProgressDraft(task.progress);
    setProgressNote("");
    setSubmitNote("");
    setDeliverableDraft(null);
    setDeliverableNotes("");
    setDetailTab("work");
  }

  async function runMutation(
    taskId: string,
    payload: Record<string, unknown>,
    successMsg: string,
  ) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: actorHeaders,
        body: JSON.stringify(payload),
      });
      const json = await safeParseJson<{
        success?: boolean;
        error?: string;
        data?: { task?: OperationalTask };
      }>(res);
      if (!res.ok || !json?.success || !json.data?.task) {
        onNotify(json?.error || "Could not update task.");
        return false;
      }
      setSelectedTask(json.data.task);
      setProgressDraft(json.data.task.progress);
      await loadMyTasks();
      emitTasksUpdatedSignal();
      onNotify(successMsg);
      return true;
    } catch {
      onNotify("Network error while updating task.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelectDeliverable(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const draft = await readTaskAttachmentFile(file);
      setDeliverableDraft(draft);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not load file.");
    } finally {
      event.target.value = "";
    }
  }

  async function handleUploadDeliverable() {
    if (!selectedTask || !deliverableDraft) return;
    const ok = await runMutation(
      selectedTask.id,
      {
        action: "upload_deliverable",
        file: deliverableDraft,
        notes: deliverableNotes.trim() || undefined,
      },
      `Deliverable "${deliverableDraft.name}" uploaded.`,
    );
    if (ok) {
      setDeliverableDraft(null);
      setDeliverableNotes("");
    }
  }

  async function handlePostComment(event: FormEvent) {
    event.preventDefault();
    if (!selectedTask || !newComment.trim()) return;
    const ok = await runMutation(
      selectedTask.id,
      { action: "add_comment", message: newComment.trim() },
      "Comment added to task.",
    );
    if (ok) {
      setNewComment("");
    }
  }

  return (
    <section className="page-section hoo-task-workspace">
      <PageHeader eyebrow={eyebrow} title={title} copy={copy} />

      {/* Summary KPIs */}
      <div className="hoo-kpi-grid hoo-kpi-grid-4">
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Assigned to Me</span>
            <ClipboardList size={16} />
          </div>
          <strong className="tabular-nums">{metrics.total}</strong>
          <small>
            {metrics.unacknowledged > 0
              ? `${metrics.unacknowledged} awaiting acknowledgment`
              : "All assignments acknowledged"}
          </small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Active Work</span>
            <Clock3 size={16} />
          </div>
          <strong className="tabular-nums">{metrics.active}</strong>
          <small>Pending & In Progress</small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Review Cycle</span>
            <Layers size={16} />
          </div>
          <strong className="tabular-nums">{metrics.reviewCycle}</strong>
          <small>Under Review or Revisions</small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Completed</span>
            <CheckCircle2 size={16} />
          </div>
          <strong className="tabular-nums">{metrics.completed}</strong>
          <small>Approved by HOO</small>
        </article>
      </div>

      {/* Filters */}
      <div className="hoo-filter-bar">
        <label className="inline-search hoo-search-input">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your tasks by title, code, type, or project..."
          />
        </label>
        <select
          aria-label="Filter my tasks by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as OperationalTaskStatus | "All")
          }
        >
          <option value="All">All Statuses</option>
          {OPERATIONAL_TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter my tasks by type"
          value={typeFilter}
          onChange={(e) =>
            setTypeFilter(e.target.value as OperationalTaskType | "All")
          }
        >
          <option value="All">All Task Types</option>
          {OPERATIONAL_TASK_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button button-secondary whitespace-nowrap"
          onClick={() => void loadMyTasks()}
          disabled={loading}
        >
          <RotateCcw size={14} /> Refresh
        </button>
      </div>

      {/* Authorized Task List */}
      <div className="panel hoo-table-panel">
        {visibleTasks.length > 0 ? (
          <div className="table-wrap">
            <table className="hoo-tasks-table">
              <thead>
                <tr>
                  <th>Task Details</th>
                  <th>Department & Project</th>
                  <th>Acknowledgment</th>
                  <th>Schedule & Progress</th>
                  <th>Status</th>
                  <th className="hoo-col-actions">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleTasks.map((task) => {
                  const mine = myAssigneeRecord(task);
                  const isOverdue =
                    task.status !== "Completed" &&
                    task.status !== "Rejected" &&
                    task.dueDate < todayIso;
                  const typeLabel =
                    task.taskType === "Custom" && task.customTypeLabel
                      ? task.customTypeLabel
                      : task.taskType;
                  return (
                    <tr key={task.id}>
                      <td>
                        <div className="hoo-task-primary">
                          <button
                            type="button"
                            className="hoo-task-title-btn"
                            onClick={() => openTask(task)}
                          >
                            {task.title}
                          </button>
                          <span className="hoo-task-meta-line tabular-nums">
                            {task.id} · {typeLabel} ·{" "}
                            <strong
                              className={`hoo-priority-text is-${task.priority.toLowerCase()}`}
                            >
                              {task.priority}
                            </strong>{" "}
                            · Assigned by {task.createdBy}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="hoo-cell-stack">
                          <strong>{task.department}</strong>
                          <small>{task.projectName || "General operational task"}</small>
                        </div>
                      </td>
                      <td>
                        {mine?.acknowledgedAt ? (
                          <span className="hoo-ack-label is-ack">
                            <UserCheck size={13} /> Acknowledged
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="button button-secondary hoo-btn-sm"
                            disabled={submitting}
                            onClick={() =>
                              void runMutation(
                                task.id,
                                { action: "acknowledge" },
                                `${task.id} acknowledged.`,
                              )
                            }
                          >
                            <ClipboardCheck size={13} /> Acknowledge
                          </button>
                        )}
                      </td>
                      <td>
                        <div className="hoo-schedule-cell">
                          <span
                            className={`hoo-due-date tabular-nums ${isOverdue ? "is-overdue" : ""}`}
                          >
                            {formatTaskDate(task.startDate)} – {formatTaskDate(task.dueDate)}
                            {isOverdue ? " · Overdue" : ""}
                          </span>
                          <div className="hoo-progress-inline">
                            <span className="hoo-progress-track">
                              <i style={{ width: `${task.progress}%` }} />
                            </span>
                            <small className="tabular-nums">{task.progress}%</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`status-pill ${taskStatusSlug(task.status)}`}>
                          {task.status}
                        </span>
                      </td>
                      <td className="hoo-col-actions">
                        <button
                          type="button"
                          className="button button-primary hoo-btn-sm"
                          onClick={() => openTask(task)}
                        >
                          Work on Task
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <ClipboardList size={28} />
            <h3>{loading ? "Loading your tasks…" : "No tasks assigned to you"}</h3>
            <p>
              {loading
                ? "Fetching tasks authorized for your employee account."
                : "Tasks assigned to you by Head of Operations will appear here."}
            </p>
          </div>
        )}
      </div>

      {/* Employee Task Execution Modal */}
      {selectedTask && (
        <div className="dialog-backdrop" onClick={() => setSelectedTask(null)}>
          <div
            className="dialog hoo-detail-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialog-head">
              <div>
                <span className="eyebrow tabular-nums">
                  {selectedTask.id} ·{" "}
                  {selectedTask.taskType === "Custom" && selectedTask.customTypeLabel
                    ? selectedTask.customTypeLabel
                    : selectedTask.taskType}{" "}
                  · {selectedTask.department}
                </span>
                <h2>{selectedTask.title}</h2>
                <p>
                  Assigned by {selectedTask.createdBy} · Due{" "}
                  {formatTaskDate(selectedTask.dueDate)}
                </p>
              </div>
              <div className="hoo-detail-head-actions">
                <span
                  className={`status-pill ${taskStatusSlug(selectedTask.status)}`}
                >
                  {selectedTask.status}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setSelectedTask(null)}
                  aria-label="Close task modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {selectedTask.reviewDecision &&
              (selectedTask.status === "Changes Requested" ||
                selectedTask.status === "Rejected") && (
                <div className="hoo-inline-alert is-warning">
                  <AlertTriangle size={16} />
                  <div>
                    <strong>
                      HOO Feedback ({selectedTask.reviewDecision.decision})
                    </strong>
                    <span>
                      {selectedTask.reviewDecision.comment} —{" "}
                      {selectedTask.reviewDecision.reviewedBy} (
                      {formatTaskTimestamp(selectedTask.reviewDecision.reviewedAt)})
                    </span>
                  </div>
                </div>
              )}

            <div className="hoo-detail-meta-grid">
              <div>
                <small>Priority</small>
                <strong
                  className={`hoo-priority-text is-${selectedTask.priority.toLowerCase()}`}
                >
                  {selectedTask.priority}
                </strong>
              </div>
              <div>
                <small>Schedule</small>
                <strong className="tabular-nums">
                  {formatTaskDate(selectedTask.startDate)} –{" "}
                  {formatTaskDate(selectedTask.dueDate)}
                </strong>
              </div>
              <div>
                <small>Project</small>
                <strong>
                  {selectedTask.projectName || "General operational task"}
                </strong>
              </div>
              <div>
                <small>Progress</small>
                <strong className="tabular-nums">{selectedTask.progress}%</strong>
              </div>
            </div>

            <div className="hoo-detail-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === "work"}
                className={detailTab === "work" ? "is-active" : ""}
                onClick={() => setDetailTab("work")}
              >
                <Layers size={14} /> Work & Deliverables
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === "comments"}
                className={detailTab === "comments" ? "is-active" : ""}
                onClick={() => setDetailTab("comments")}
              >
                <MessageSquare size={14} /> Comments ({selectedTask.comments.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === "history"}
                className={detailTab === "history" ? "is-active" : ""}
                onClick={() => setDetailTab("history")}
              >
                <History size={14} /> History ({selectedTask.history.length})
              </button>
            </div>

            {detailTab === "work" && (
              <div className="hoo-detail-body">
                {selectedTask.description && (
                  <div className="hoo-section-block">
                    <h3>Briefing & Instructions</h3>
                    <p className="hoo-desc-copy">{selectedTask.description}</p>
                  </div>
                )}

                {selectedTask.attachments.length > 0 && (
                  <div className="hoo-section-block">
                    <h3>Briefing Attachments</h3>
                    <div className="hoo-file-list">
                      {selectedTask.attachments.map((f) => (
                        <a
                          key={f.id}
                          href={f.dataUrl}
                          download={f.name}
                          className="hoo-file-row"
                        >
                          <Paperclip size={14} />
                          <div>
                            <strong>{f.name}</strong>
                            <small className="tabular-nums">
                              {formatTaskBytes(f.size)} · Shared by {f.uploadedBy}
                            </small>
                          </div>
                          <Download size={14} />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {!myAssigneeRecord(selectedTask)?.acknowledgedAt &&
                  selectedTask.status !== "Completed" &&
                  selectedTask.status !== "Rejected" && (
                    <div className="hoo-ack-banner">
                      <div>
                        <strong>Confirm assignment receipt</strong>
                        <small>
                          Acknowledge this task to notify Head of Operations you have received it.
                        </small>
                      </div>
                      <button
                        type="button"
                        className="button button-primary whitespace-nowrap"
                        disabled={submitting}
                        onClick={() =>
                          void runMutation(
                            selectedTask.id,
                            { action: "acknowledge" },
                            `${selectedTask.id} acknowledged.`,
                          )
                        }
                      >
                        <UserCheck size={14} /> Acknowledge Task
                      </button>
                    </div>
                  )}

                {selectedTask.status !== "Completed" &&
                  selectedTask.status !== "Rejected" && (
                    <>
                      {/* Update progress */}
                      <div className="hoo-section-block hoo-work-card">
                        <div className="hoo-work-head">
                          <h3>Update Progress</h3>
                          <strong className="tabular-nums">{progressDraft}%</strong>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={progressDraft}
                          onChange={(e) => setProgressDraft(Number(e.target.value))}
                        />
                        <div className="hoo-work-row">
                          <input
                            value={progressNote}
                            onChange={(e) => setProgressNote(e.target.value)}
                            placeholder="Optional progress note (e.g. Audio synced, awaiting color pass)..."
                          />
                          <button
                            type="button"
                            className="button button-secondary whitespace-nowrap"
                            disabled={submitting}
                            onClick={() =>
                              void runMutation(
                                selectedTask.id,
                                {
                                  action: "update_progress",
                                  progress: progressDraft,
                                  note: progressNote.trim() || undefined,
                                },
                                `Progress saved at ${progressDraft}%.`,
                              )
                            }
                          >
                            Save Progress
                          </button>
                        </div>
                      </div>

                      {/* Upload Deliverable */}
                      <div className="hoo-section-block hoo-work-card">
                        <h3>Upload Deliverable</h3>
                        <div className="hoo-upload-zone">
                          <label className="hoo-upload-trigger">
                            <Upload size={14} />
                            <span>
                              {deliverableDraft
                                ? `${deliverableDraft.name} (${formatTaskBytes(deliverableDraft.size)})`
                                : "Choose deliverable file (PDF, image, document, archive · max 2 MB)"}
                            </span>
                            <input
                              type="file"
                              onChange={(e) => void handleSelectDeliverable(e)}
                            />
                          </label>
                        </div>
                        {deliverableDraft && (
                          <div className="hoo-work-row">
                            <input
                              value={deliverableNotes}
                              onChange={(e) => setDeliverableNotes(e.target.value)}
                              placeholder="Deliverable note (optional)..."
                            />
                            <button
                              type="button"
                              className="button button-primary whitespace-nowrap"
                              disabled={submitting}
                              onClick={() => void handleUploadDeliverable()}
                            >
                              <Upload size={14} /> Upload Deliverable
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                {/* Uploaded Deliverables */}
                <div className="hoo-section-block">
                  <h3>Uploaded Deliverables ({selectedTask.deliverables.length})</h3>
                  {selectedTask.deliverables.length > 0 ? (
                    <div className="hoo-file-list">
                      {selectedTask.deliverables.map((d) => (
                        <a
                          key={d.id}
                          href={d.dataUrl}
                          download={d.name}
                          className="hoo-file-row"
                        >
                          <FileText size={14} />
                          <div>
                            <strong>{d.name}</strong>
                            <small className="tabular-nums">
                              {formatTaskBytes(d.size)} · By {d.uploadedBy} ·{" "}
                              {formatTaskTimestamp(d.uploadedAt)}
                              {d.notes ? ` · "${d.notes}"` : ""}
                            </small>
                          </div>
                          <Download size={14} />
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p className="hoo-muted-note">No deliverables uploaded yet.</p>
                  )}
                </div>

                {/* Submit for HOO Review */}
                {selectedTask.status !== "Completed" &&
                  selectedTask.status !== "Rejected" && (
                    <div className="hoo-review-panel">
                      <div className="hoo-review-head">
                        <h3>Submit Task for HOO Review</h3>
                        {selectedTask.status === "Under Review" && (
                          <small>Currently awaiting HOO approval</small>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={submitNote}
                        onChange={(e) => setSubmitNote(e.target.value)}
                        placeholder="Summarize completed deliverables or notes for Head of Operations..."
                      />
                      <div className="hoo-review-actions">
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={submitting}
                          onClick={() =>
                            void runMutation(
                              selectedTask.id,
                              {
                                action: "submit_review",
                                note: submitNote.trim() || undefined,
                              },
                              `${selectedTask.id} submitted for HOO review.`,
                            )
                          }
                        >
                          <Send size={14} />{" "}
                          {selectedTask.status === "Under Review"
                            ? "Resubmit Update for Review"
                            : "Submit for Review"}
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            )}

            {detailTab === "comments" && (
              <div className="hoo-detail-body">
                <div className="hoo-comment-thread">
                  {selectedTask.comments.map((c) => (
                    <article key={c.id} className="hoo-comment-card">
                      <div className="hoo-comment-head">
                        <strong>
                          {c.authorName} · <em>{c.authorRole}</em>
                        </strong>
                        <time className="tabular-nums">
                          {formatTaskTimestamp(c.createdAt)}
                        </time>
                      </div>
                      <p>{c.message}</p>
                    </article>
                  ))}
                  {selectedTask.comments.length === 0 && (
                    <p className="hoo-muted-note">No comments yet.</p>
                  )}
                </div>
                <form className="hoo-comment-form" onSubmit={handlePostComment}>
                  <input
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment or update for HOO..."
                  />
                  <button
                    type="submit"
                    className="button button-primary whitespace-nowrap"
                    disabled={submitting || !newComment.trim()}
                  >
                    <Send size={14} /> Send
                  </button>
                </form>
              </div>
            )}

            {detailTab === "history" && (
              <div className="hoo-detail-body">
                <div className="hoo-history-timeline">
                  {selectedTask.history
                    .slice()
                    .reverse()
                    .map((h) => (
                      <div key={h.id} className="hoo-history-item">
                        <CalendarDays size={14} />
                        <div>
                          <div className="hoo-history-top">
                            <strong>{h.action}</strong>
                            <time className="tabular-nums">
                              {formatTaskTimestamp(h.createdAt)}
                            </time>
                          </div>
                          <p>{h.summary}</p>
                          <small>
                            {h.actorName} ({h.actorRole})
                            {h.fromStatus && h.toStatus
                              ? ` · ${h.fromStatus} -> ${h.toStatus}`
                              : ""}
                          </small>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="hoo-detail-footer">
              <span />
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setSelectedTask(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
