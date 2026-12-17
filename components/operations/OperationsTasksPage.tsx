"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  History,
  Layers,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Project, User } from "../../lib/types";
import {
  DirectoryEmployeeRecord,
  EmployeeTaskStats,
  OPERATIONAL_TASK_PRIORITIES,
  OPERATIONAL_TASK_STATUSES,
  OPERATIONAL_TASK_TYPES,
  OperationalTask,
  OperationalTaskPriority,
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

type ViewTab = "tasks" | "statistics";
type DetailTab = "overview" | "comments" | "history";

interface TaskFormState {
  title: string;
  description: string;
  taskType: OperationalTaskType;
  customTypeLabel: string;
  department: string;
  projectId: string;
  priority: OperationalTaskPriority;
  startDate: string;
  dueDate: string;
  assigneeEmployeeIds: string[];
  attachments: TaskAttachmentDraft[];
}

function defaultFormState(projects: Project[], defaultDept = "Technical"): TaskFormState {
  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  return {
    title: "",
    description: "",
    taskType: "Technical",
    customTypeLabel: "",
    department: defaultDept,
    projectId: projects[0]?.id ?? "",
    priority: "Medium",
    startDate: today,
    dueDate: nextWeek,
    assigneeEmployeeIds: [],
    attachments: [],
  };
}

export function OperationsTasksPage({
  projects,
  user,
  onNotify,
  initialTaskId,
  onClearInitialTask,
}: {
  projects: Project[];
  user?: User;
  onNotify: (message: string) => void;
  initialTaskId?: string | null;
  onClearInitialTask?: () => void;
}) {
  const [tasks, setTasks] = useState<OperationalTask[]>([]);
  const [employees, setEmployees] = useState<DirectoryEmployeeRecord[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [employeeStats, setEmployeeStats] = useState<EmployeeTaskStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [viewTab, setViewTab] = useState<ViewTab>("tasks");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<OperationalTaskStatus | "All">("All");
  const [departmentFilter, setDepartmentFilter] = useState<string>("All");
  const [typeFilter, setTypeFilter] = useState<OperationalTaskType | "All">("All");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("All");

  const [statsDeptFilter, setStatsDeptFilter] = useState<string>("All");
  const [statsQuery, setStatsQuery] = useState<string>("");

  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<OperationalTask | null>(null);
  const [form, setForm] = useState<TaskFormState>(() => {
    const base = defaultFormState(projects);
    return { ...base, taskType: "Technical" };
  });
  const [pickerScope, setPickerScope] = useState<"department" | "all">("all");
  const [pickerSearch, setPickerSearch] = useState("");
  const [formError, setFormError] = useState("");

  const [selectedTask, setSelectedTask] = useState<OperationalTask | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [reviewComment, setReviewComment] = useState("");
  const [newComment, setNewComment] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const actorHeaders = useMemo(
    () => buildTaskActorHeaders(user, "hoo"),
    [user],
  );

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, taskRes] = await Promise.all([
        fetch("/api/employees?includeExecutive=false", {
          cache: "no-store",
          headers: actorHeaders,
        }),
        fetch("/api/tasks", {
          cache: "no-store",
          headers: actorHeaders,
        }),
      ]);

      const empJson = await safeParseJson<{
        success?: boolean;
        data?: { employees?: DirectoryEmployeeRecord[]; departments?: string[] };
      }>(empRes);
      if (empJson?.success && empJson.data) {
        const roster = (empJson.data.employees ?? []).filter(
          (e) => e.roleKey !== "hoo",
        );
        setEmployees(roster);
        const deptSet = Array.from(
          new Set([
            ...(empJson.data.departments ?? []),
            ...roster.map((r) => r.department),
            "Operations",
          ]),
        ).sort((a, b) => a.localeCompare(b));
        setDepartments(deptSet);
      }

      const taskJson = await safeParseJson<{
        success?: boolean;
        data?: {
          tasks?: OperationalTask[];
          employeeStats?: EmployeeTaskStats[];
        };
      }>(taskRes);
      if (taskJson?.success && taskJson.data) {
        const loadedTasks = taskJson.data.tasks ?? [];
        setTasks(loadedTasks);
        setEmployeeStats(taskJson.data.employeeStats ?? []);
        setSelectedTask((prev) =>
          prev ? loadedTasks.find((t) => t.id === prev.id) ?? null : null,
        );
      }
    } catch {
      onNotify("Could not refresh operational tasks workspace.");
    } finally {
      setLoading(false);
    }
  }, [actorHeaders, onNotify]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!initialTaskId || !tasks.length) return;
    const target = tasks.find((t) => t.id === initialTaskId);
    if (target) {
      setSelectedTask(target);
      setDetailTab("overview");
      setViewTab("tasks");
      onClearInitialTask?.();
    }
  }, [initialTaskId, tasks, onClearInitialTask]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const summary = useMemo(() => {
    const total = tasks.length;
    const pending = tasks.filter((t) => t.status === "Pending").length;
    const inProgress = tasks.filter((t) => t.status === "In Progress").length;
    const underReview = tasks.filter((t) => t.status === "Under Review").length;
    const changesRequested = tasks.filter(
      (t) => t.status === "Changes Requested",
    ).length;
    const completed = tasks.filter((t) => t.status === "Completed").length;
    const overdue = tasks.filter(
      (t) =>
        t.status !== "Completed" &&
        t.status !== "Rejected" &&
        t.dueDate < todayIso,
    ).length;
    const completionPct = total ? Math.round((completed / total) * 100) : 0;
    return {
      total,
      active: pending + inProgress,
      pending,
      inProgress,
      underReview,
      changesRequested,
      completed,
      overdue,
      completionPct,
    };
  }, [tasks, todayIso]);

  const allDepartmentOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...departments,
          ...tasks.map((t) => t.department).filter(Boolean),
        ]),
      ).sort((a, b) => a.localeCompare(b)),
    [departments, tasks],
  );

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter !== "All" && task.status !== statusFilter) return false;
      if (
        departmentFilter !== "All" &&
        task.department.toLowerCase() !== departmentFilter.toLowerCase()
      ) {
        return false;
      }
      if (typeFilter !== "All" && task.taskType !== typeFilter) return false;
      if (
        assigneeFilter !== "All" &&
        !task.assignees.some((a) => a.employeeId === assigneeFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        task.id,
        task.title,
        task.department,
        task.taskType,
        task.customTypeLabel ?? "",
        task.projectName ?? "",
        ...task.assignees.map((a) => `${a.name} ${a.department} ${a.designation}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tasks, query, statusFilter, departmentFilter, typeFilter, assigneeFilter]);

  const visibleStats = useMemo(() => {
    const q = statsQuery.trim().toLowerCase();
    return employeeStats.filter((stat) => {
      if (
        statsDeptFilter !== "All" &&
        stat.department.toLowerCase() !== statsDeptFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return `${stat.name} ${stat.employeeId} ${stat.department} ${stat.designation}`
        .toLowerCase()
        .includes(q);
    });
  }, [employeeStats, statsDeptFilter, statsQuery]);

  const pickerEmployees = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return employees.filter((emp) => {
      if (
        pickerScope === "department" &&
        form.department &&
        emp.department.toLowerCase() !== form.department.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return `${emp.name} ${emp.department} ${emp.designation} ${emp.employeeId}`
        .toLowerCase()
        .includes(q);
    });
  }, [employees, pickerScope, form.department, pickerSearch]);

  function openCreateModal(presetEmployee?: DirectoryEmployeeRecord | EmployeeTaskStats) {
    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const dept = presetEmployee?.department || allDepartmentOptions[0] || "Technical";
    setEditingTask(null);
    setForm({
      title: "",
      description: "",
      taskType: dept === "Finance" ? "Finance" : dept === "Production" ? "Production" : "Technical",
      customTypeLabel: "",
      department: dept,
      projectId: "",
      priority: "Medium",
      startDate: today,
      dueDate: nextWeek,
      assigneeEmployeeIds: presetEmployee ? [presetEmployee.employeeId] : [],
      attachments: [],
    });
    setPickerScope(presetEmployee ? "department" : "all");
    setPickerSearch("");
    setFormError("");
    setShowModal(true);
  }

  function openEditModal(task: OperationalTask) {
    setEditingTask(task);
    setForm({
      title: task.title,
      description: task.description,
      taskType: task.taskType,
      customTypeLabel: task.customTypeLabel ?? "",
      department: task.department,
      projectId: task.projectId ?? "",
      priority: task.priority,
      startDate: task.startDate,
      dueDate: task.dueDate,
      assigneeEmployeeIds: task.assignees.map((a) => a.employeeId),
      attachments: [],
    });
    setPickerScope("all");
    setPickerSearch("");
    setFormError("");
    setShowModal(true);
  }

  function toggleAssignee(employeeId: string) {
    setForm((prev) => {
      const exists = prev.assigneeEmployeeIds.includes(employeeId);
      return {
        ...prev,
        assigneeEmployeeIds: exists
          ? prev.assigneeEmployeeIds.filter((id) => id !== employeeId)
          : [...prev.assigneeEmployeeIds, employeeId],
      };
    });
  }

  async function handleAttachmentUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setFormError("");
    try {
      const parsed = await Promise.all(files.map((f) => readTaskAttachmentFile(f)));
      setForm((prev) => ({
        ...prev,
        attachments: [...prev.attachments, ...parsed].slice(0, 10),
      }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not attach file.");
    } finally {
      event.target.value = "";
    }
  }

  async function handleSubmitTask(event: FormEvent) {
    event.preventDefault();
    setFormError("");

    if (!form.title.trim()) {
      setFormError("Please enter a task title.");
      return;
    }
    if (!form.department.trim()) {
      setFormError("Please select a target department.");
      return;
    }
    if (form.taskType === "Custom" && !form.customTypeLabel.trim()) {
      setFormError("Specify a custom task category name.");
      return;
    }
    if (form.dueDate < form.startDate) {
      setFormError("Due date must be on or after the start date.");
      return;
    }
    if (form.assigneeEmployeeIds.length === 0) {
      setFormError("Select at least one employee from the Employee Directory.");
      return;
    }

    const linkedProject = projects.find((p) => p.id === form.projectId);
    setSubmitting(true);
    try {
      if (editingTask) {
        const res = await fetch(`/api/tasks/${editingTask.id}`, {
          method: "PATCH",
          headers: actorHeaders,
          body: JSON.stringify({
            action: "update_details",
            title: form.title.trim(),
            description: form.description.trim(),
            taskType: form.taskType,
            customTypeLabel:
              form.taskType === "Custom" ? form.customTypeLabel.trim() : "",
            department: form.department.trim(),
            projectId: linkedProject?.id ?? "",
            projectName: linkedProject?.name ?? "",
            priority: form.priority,
            startDate: form.startDate,
            dueDate: form.dueDate,
            assigneeEmployeeIds: form.assigneeEmployeeIds,
          }),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
        }>(res);
        if (!res.ok || !json?.success) {
          setFormError(json?.error || "Could not update task.");
          return;
        }
        onNotify(`${editingTask.id} updated and assignees notified.`);
      } else {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: actorHeaders,
          body: JSON.stringify({
            title: form.title.trim(),
            description: form.description.trim(),
            taskType: form.taskType,
            customTypeLabel:
              form.taskType === "Custom" ? form.customTypeLabel.trim() : undefined,
            department: form.department.trim(),
            projectId: linkedProject?.id || undefined,
            projectName: linkedProject?.name || undefined,
            priority: form.priority,
            startDate: form.startDate,
            dueDate: form.dueDate,
            assigneeEmployeeIds: form.assigneeEmployeeIds,
            attachments: form.attachments,
          }),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          data?: { task?: OperationalTask };
        }>(res);
        if (!res.ok || !json?.success || !json.data?.task) {
          setFormError(json?.error || "Could not create task.");
          return;
        }
        onNotify(
          `${json.data.task.id} assigned to ${json.data.task.assignees.map((a) => a.name).join(", ")}.`,
        );
      }
      setShowModal(false);
      await loadWorkspace();
      emitTasksUpdatedSignal();
    } catch {
      setFormError("Network error while saving task.");
    } finally {
      setSubmitting(false);
    }
  }

  async function runTaskMutation(
    taskId: string,
    payload: Record<string, unknown>,
    successMessage: string,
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
      await loadWorkspace();
      emitTasksUpdatedSignal();
      onNotify(successMessage);
      return true;
    } catch {
      onNotify("Network error while updating task.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewAction(action: "approve" | "request_changes" | "reject" | "reopen") {
    if (!selectedTask) return;
    if ((action === "request_changes" || action === "reject") && !reviewComment.trim()) {
      onNotify(
        action === "reject"
          ? "Enter a reason before rejecting this task."
          : "Enter revision instructions before requesting changes.",
      );
      return;
    }
    const labelMap: Record<typeof action, string> = {
      approve: `${selectedTask.id} approved and marked Completed.`,
      request_changes: `Revisions requested on ${selectedTask.id}. Assignee notified.`,
      reject: `${selectedTask.id} marked Rejected. Assignee notified.`,
      reopen: `${selectedTask.id} reopened for active work.`,
    };
    const ok = await runTaskMutation(
      selectedTask.id,
      { action, comment: reviewComment.trim() || undefined },
      labelMap[action],
    );
    if (ok) {
      setReviewComment("");
    }
  }

  async function handlePostComment(event: FormEvent) {
    event.preventDefault();
    if (!selectedTask || !newComment.trim()) return;
    const ok = await runTaskMutation(
      selectedTask.id,
      { action: "add_comment", message: newComment.trim() },
      "Comment posted and assignees notified.",
    );
    if (ok) {
      setNewComment("");
    }
  }

  async function handleDeleteTask(taskId: string) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "DELETE",
        headers: actorHeaders,
      });
      const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok || !json?.success) {
        onNotify(json?.error || "Could not delete task.");
        return;
      }
      setConfirmDeleteId(null);
      setSelectedTask(null);
      await loadWorkspace();
      emitTasksUpdatedSignal();
      onNotify(`Task ${taskId} deleted.`);
    } catch {
      onNotify("Network error while deleting task.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-section operations-tasks hoo-task-workspace">
      <PageHeader
        eyebrow="OPERATIONS / TASK MANAGEMENT"
        title="Operational Task Management"
        copy="Assign operational tasks across all departments from the live Employee Directory, review deliverables, and track employee delivery statistics."
        action="Create & Assign Task"
        onAction={() => openCreateModal()}
      />

      {/* 5-card KPI strip */}
      <div className="hoo-kpi-grid">
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Total Tasks</span>
            <ClipboardList size={16} />
          </div>
          <strong className="tabular-nums">{summary.total}</strong>
          <small>
            {allDepartmentOptions.length} active departments · {employees.length} staff
          </small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Pending & In Progress</span>
            <Clock3 size={16} />
          </div>
          <strong className="tabular-nums">{summary.active}</strong>
          <small>
            {summary.pending} pending · {summary.inProgress} in progress
          </small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Under Review</span>
            <Layers size={16} />
          </div>
          <strong className="tabular-nums">{summary.underReview}</strong>
          <small>Awaiting HOO decision</small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Revisions & Overdue</span>
            <AlertTriangle size={16} />
          </div>
          <strong className="tabular-nums">
            {summary.changesRequested + summary.overdue}
          </strong>
          <small>
            {summary.changesRequested} changes requested · {summary.overdue} overdue
          </small>
        </article>
        <article className="hoo-kpi-card">
          <div className="hoo-kpi-head">
            <span>Completed</span>
            <CheckCircle2 size={16} />
          </div>
          <strong className="tabular-nums">{summary.completed}</strong>
          <small className="tabular-nums">{summary.completionPct}% overall completion</small>
        </article>
      </div>

      {/* Sub-navigation */}
      <div className="hoo-subnav">
        <div className="hoo-subnav-tabs" role="tablist" aria-label="Task console views">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "tasks"}
            className={viewTab === "tasks" ? "is-active" : ""}
            onClick={() => setViewTab("tasks")}
          >
            <ClipboardList size={15} />
            <span>Task Directory & Pipeline</span>
            <em className="tabular-nums">{tasks.length}</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "statistics"}
            className={viewTab === "statistics" ? "is-active" : ""}
            onClick={() => setViewTab("statistics")}
          >
            <BarChart3 size={15} />
            <span>Employee Workload & Statistics</span>
            <em className="tabular-nums">{employeeStats.length}</em>
          </button>
        </div>
        <button
          type="button"
          className="button button-secondary whitespace-nowrap"
          onClick={() => void loadWorkspace()}
          disabled={loading}
        >
          <RotateCcw size={14} /> Refresh
        </button>
      </div>

      {viewTab === "tasks" ? (
        <>
          <div className="hoo-filter-bar">
            <label className="inline-search hoo-search-input">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, ID, assignee, department, or project..."
              />
            </label>
            <select
              aria-label="Filter by status"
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
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="All">All Departments</option>
              {allDepartmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by task type"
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
            <select
              aria-label="Filter by employee"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
            >
              <option value="All">All Assignees</option>
              {employees.map((emp) => (
                <option key={emp.employeeId} value={emp.employeeId}>
                  {emp.name} ({emp.department})
                </option>
              ))}
            </select>
          </div>

          <div className="panel hoo-table-panel">
            {visibleTasks.length > 0 ? (
              <div className="table-wrap">
                <table className="hoo-tasks-table">
                  <thead>
                    <tr>
                      <th>Task Details</th>
                      <th>Department & Project</th>
                      <th>Assigned Employees</th>
                      <th>Schedule & Progress</th>
                      <th>Status</th>
                      <th className="hoo-col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTasks.map((task) => {
                      const isOverdue =
                        task.status !== "Completed" &&
                        task.status !== "Rejected" &&
                        task.dueDate < todayIso;
                      const ackCount = task.assignees.filter((a) => a.acknowledgedAt).length;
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
                                onClick={() => {
                                  setSelectedTask(task);
                                  setDetailTab("overview");
                                  setReviewComment("");
                                }}
                              >
                                {task.title}
                              </button>
                              <span className="hoo-task-meta-line tabular-nums">
                                {task.id} · {typeLabel} ·{" "}
                                <strong
                                  className={`hoo-priority-text is-${task.priority.toLowerCase()}`}
                                >
                                  {task.priority}
                                </strong>
                                {task.attachments.length > 0 &&
                                  ` · ${task.attachments.length} file${task.attachments.length > 1 ? "s" : ""}`}
                                {task.deliverables.length > 0 &&
                                  ` · ${task.deliverables.length} deliverable${task.deliverables.length > 1 ? "s" : ""}`}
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
                            <div className="hoo-cell-stack">
                              <strong>
                                {task.assignees[0]?.name || "Unassigned"}
                                {task.assignees.length > 1
                                  ? ` +${task.assignees.length - 1} more`
                                  : ""}
                              </strong>
                              <small className="tabular-nums">
                                {ackCount}/{task.assignees.length} acknowledged
                              </small>
                            </div>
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
                            <span
                              className={`status-pill ${taskStatusSlug(task.status)}`}
                            >
                              {task.status}
                            </span>
                          </td>
                          <td className="hoo-col-actions">
                            <div className="hoo-row-actions">
                              <button
                                type="button"
                                className="button button-secondary hoo-btn-sm"
                                onClick={() => {
                                  setSelectedTask(task);
                                  setDetailTab("overview");
                                  setReviewComment("");
                                }}
                              >
                                {task.status === "Under Review" ? "Review" : "Open"}
                              </button>
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Edit ${task.id}`}
                                onClick={() => openEditModal(task)}
                              >
                                <Pencil size={14} />
                              </button>
                            </div>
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
                <h3>{loading ? "Loading operational tasks…" : "No operational tasks match"}</h3>
                <p>
                  {loading
                    ? "Fetching live tasks and directory assignments."
                    : "Adjust the search/filters or create a new task."}
                </p>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Employee-wise Statistics Panel */
        <>
          <div className="hoo-filter-bar">
            <label className="inline-search hoo-search-input">
              <Search size={15} />
              <input
                value={statsQuery}
                onChange={(e) => setStatsQuery(e.target.value)}
                placeholder="Search employee name, ID, designation, or department..."
              />
            </label>
            <select
              aria-label="Filter employee statistics by department"
              value={statsDeptFilter}
              onChange={(e) => setStatsDeptFilter(e.target.value)}
            >
              <option value="All">All Departments</option>
              {allDepartmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <div className="panel hoo-table-panel">
            <div className="table-wrap">
              <table className="hoo-stats-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department & Designation</th>
                    <th className="hoo-num">Assigned</th>
                    <th className="hoo-num">Pending</th>
                    <th className="hoo-num">In Progress</th>
                    <th className="hoo-num">Review</th>
                    <th className="hoo-num">Revisions</th>
                    <th className="hoo-num">Completed</th>
                    <th className="hoo-num">Overdue</th>
                    <th>Avg Progress</th>
                    <th className="hoo-num">On-Time</th>
                    <th className="hoo-col-actions">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStats.map((stat) => (
                    <tr key={stat.employeeId}>
                      <td>
                        <div className="hoo-cell-stack">
                          <strong>{stat.name}</strong>
                          <small className="tabular-nums">{stat.employeeId}</small>
                        </div>
                      </td>
                      <td>
                        <div className="hoo-cell-stack">
                          <strong>{stat.department}</strong>
                          <small>{stat.designation}</small>
                        </div>
                      </td>
                      <td className="hoo-num tabular-nums">
                        <strong>{stat.totalAssigned}</strong>
                      </td>
                      <td className="hoo-num tabular-nums">{stat.pending}</td>
                      <td className="hoo-num tabular-nums">{stat.inProgress}</td>
                      <td className="hoo-num tabular-nums">{stat.underReview}</td>
                      <td className="hoo-num tabular-nums">{stat.changesRequested}</td>
                      <td className="hoo-num tabular-nums">{stat.completed}</td>
                      <td
                        className={`hoo-num tabular-nums ${stat.overdue > 0 ? "hoo-text-danger" : ""}`}
                      >
                        {stat.overdue}
                      </td>
                      <td>
                        <div className="hoo-progress-inline">
                          <span className="hoo-progress-track">
                            <i style={{ width: `${stat.avgProgress}%` }} />
                          </span>
                          <small className="tabular-nums">{stat.avgProgress}%</small>
                        </div>
                      </td>
                      <td className="hoo-num tabular-nums">{stat.onTimeRate}%</td>
                      <td className="hoo-col-actions">
                        <button
                          type="button"
                          className="button button-secondary hoo-btn-sm"
                          onClick={() => openCreateModal(stat)}
                        >
                          <Plus size={13} /> Assign
                        </button>
                      </td>
                    </tr>
                  ))}
                  {visibleStats.length === 0 && (
                    <tr>
                      <td colSpan={12}>
                        <div className="empty-state">
                          <Users size={26} />
                          <h3>No matching employees</h3>
                          <p>Try a different department or search filter.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Create / Edit Task Modal */}
      {showModal && (
        <div className="dialog-backdrop" onClick={() => setShowModal(false)}>
          <form
            className="dialog hoo-task-modal"
            onSubmit={handleSubmitTask}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialog-head">
              <div>
                <span className="eyebrow">
                  {editingTask ? `EDITING ${editingTask.id}` : "OPERATIONS / NEW ASSIGNMENT"}
                </span>
                <h2>
                  {editingTask ? "Update task & assignments" : "Create and assign task"}
                </h2>
                <p>
                  Assign operational deliverables dynamically to internal CMCS staff across departments.
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="hoo-inline-alert is-error" role="alert">
                <AlertTriangle size={15} />
                <span>{formError}</span>
              </div>
            )}

            <div className="hoo-modal-grid">
              <label className="hoo-field hoo-field-full">
                <span>Task Title *</span>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Capture documentary stills or reconcile Q4 vendor invoices"
                />
              </label>

              <label className="hoo-field hoo-field-full">
                <span>Description & Instructions</span>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Provide clear deliverables, scope, location, or review criteria..."
                />
              </label>

              <label className="hoo-field">
                <span>Task Type *</span>
                <select
                  value={form.taskType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      taskType: e.target.value as OperationalTaskType,
                    })
                  }
                >
                  {OPERATIONAL_TASK_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              {form.taskType === "Custom" ? (
                <label className="hoo-field">
                  <span>Custom Task Category *</span>
                  <input
                    required
                    value={form.customTypeLabel}
                    onChange={(e) =>
                      setForm({ ...form, customTypeLabel: e.target.value })
                    }
                    placeholder="e.g. Drone Survey, Studio Maintenance..."
                  />
                </label>
              ) : (
                <label className="hoo-field">
                  <span>Target Department *</span>
                  <select
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                  >
                    {allDepartmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {form.taskType === "Custom" && (
                <label className="hoo-field">
                  <span>Target Department *</span>
                  <select
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                  >
                    {allDepartmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="hoo-field">
                <span>Priority *</span>
                <select
                  value={form.priority}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      priority: e.target.value as OperationalTaskPriority,
                    })
                  }
                >
                  {OPERATIONAL_TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="hoo-field">
                <span>Linked Project (Optional)</span>
                <select
                  value={form.projectId}
                  onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                >
                  <option value="">None — General Operational Task</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id} · {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="hoo-field">
                <span>Start Date *</span>
                <input
                  required
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </label>

              <label className="hoo-field">
                <span>Due Date *</span>
                <input
                  required
                  type="date"
                  value={form.dueDate}
                  min={form.startDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </label>

              {/* Multi-select Employee Directory Picker */}
              <div className="hoo-field hoo-field-full">
                <div className="hoo-picker-header">
                  <span>
                    Assigned Employees * ({form.assigneeEmployeeIds.length} selected from Employee Directory)
                  </span>
                  <div className="hoo-picker-scope">
                    <button
                      type="button"
                      className={pickerScope === "department" ? "is-active" : ""}
                      onClick={() => setPickerScope("department")}
                    >
                      {form.department || "Selected"} dept
                    </button>
                    <button
                      type="button"
                      className={pickerScope === "all" ? "is-active" : ""}
                      onClick={() => setPickerScope("all")}
                    >
                      All departments ({employees.length})
                    </button>
                  </div>
                </div>

                <div className="hoo-picker-box">
                  <label className="inline-search hoo-picker-search">
                    <Search size={14} />
                    <input
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Filter employees by name, designation, or department..."
                    />
                  </label>
                  <div className="hoo-picker-list">
                    {pickerEmployees.map((emp) => {
                      const checked = form.assigneeEmployeeIds.includes(emp.employeeId);
                      return (
                        <label
                          key={emp.employeeId}
                          className={`hoo-picker-item ${checked ? "is-checked" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAssignee(emp.employeeId)}
                          />
                          <div>
                            <strong>{emp.name}</strong>
                            <small>
                              {emp.department} · {emp.designation} · {emp.employeeId}
                            </small>
                          </div>
                        </label>
                      );
                    })}
                    {pickerEmployees.length === 0 && (
                      <p className="hoo-picker-empty">
                        No employees in this filter. Switch to “All departments” to browse everyone.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {!editingTask && (
                <div className="hoo-field hoo-field-full">
                  <span>Briefing Attachments (Optional · Max 2 MB per file)</span>
                  <div className="hoo-upload-zone">
                    <label className="hoo-upload-trigger">
                      <Paperclip size={14} />
                      <span>Attach reference files, call sheets, or scripts</span>
                      <input
                        type="file"
                        multiple
                        onChange={(e) => void handleAttachmentUpload(e)}
                      />
                    </label>
                    {form.attachments.length > 0 && (
                      <div className="hoo-attachment-chips">
                        {form.attachments.map((file, idx) => (
                          <span key={`${file.name}-${idx}`} className="hoo-file-chip">
                            <FileText size={13} />
                            <span>
                              {file.name} ({formatTaskBytes(file.size)})
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${file.name}`}
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  attachments: prev.attachments.filter((_, i) => i !== idx),
                                }))
                              }
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setShowModal(false)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={submitting}
              >
                <Plus size={14} />{" "}
                {submitting
                  ? "Saving..."
                  : editingTask
                    ? "Save Changes"
                    : "Create & Notify Assignees"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Task Detail & HOO Review Modal */}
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
                  Assigned by {selectedTask.createdBy} on{" "}
                  {formatTaskTimestamp(selectedTask.createdAt)}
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
                  className="button button-secondary hoo-btn-sm"
                  onClick={() => openEditModal(selectedTask)}
                >
                  <Pencil size={13} /> Edit
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setSelectedTask(null)}
                  aria-label="Close task details"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="hoo-detail-meta-grid">
              <div>
                <small>Priority</small>
                <strong className={`hoo-priority-text is-${selectedTask.priority.toLowerCase()}`}>
                  {selectedTask.priority}
                </strong>
              </div>
              <div>
                <small>Schedule</small>
                <strong className="tabular-nums">
                  {formatTaskDate(selectedTask.startDate)} – {formatTaskDate(selectedTask.dueDate)}
                </strong>
              </div>
              <div>
                <small>Project</small>
                <strong>{selectedTask.projectName || "General operational task"}</strong>
              </div>
              <div>
                <small>Completion Progress</small>
                <strong className="tabular-nums">{selectedTask.progress}%</strong>
              </div>
            </div>

            <div className="hoo-detail-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === "overview"}
                className={detailTab === "overview" ? "is-active" : ""}
                onClick={() => setDetailTab("overview")}
              >
                <Layers size={14} /> Overview & Review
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

            {detailTab === "overview" && (
              <div className="hoo-detail-body">
                {selectedTask.description && (
                  <div className="hoo-section-block">
                    <h3>Instructions & Scope</h3>
                    <p className="hoo-desc-copy">{selectedTask.description}</p>
                  </div>
                )}

                <div className="hoo-section-block">
                  <h3>Assigned Employees & Acknowledgment</h3>
                  <div className="hoo-assignee-roster">
                    {selectedTask.assignees.map((a) => (
                      <div key={a.employeeId} className="hoo-assignee-row">
                        <div>
                          <strong>{a.name}</strong>
                          <small>
                            {a.department} · {a.designation} · {a.employeeId}
                          </small>
                        </div>
                        <span
                          className={`hoo-ack-label ${a.acknowledgedAt ? "is-ack" : ""}`}
                        >
                          <UserCheck size={13} />
                          {a.acknowledgedAt
                            ? `Acknowledged ${formatTaskTimestamp(a.acknowledgedAt)}`
                            : "Pending acknowledgment"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedTask.attachments.length > 0 && (
                  <div className="hoo-section-block">
                    <h3>Briefing Attachments ({selectedTask.attachments.length})</h3>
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
                              {formatTaskBytes(f.size)} · Uploaded by {f.uploadedBy}
                            </small>
                          </div>
                          <Download size={14} />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="hoo-section-block">
                  <h3>Employee Deliverables ({selectedTask.deliverables.length})</h3>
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
                    <p className="hoo-muted-note">
                      No deliverables uploaded by assigned employees yet.
                    </p>
                  )}
                </div>

                {/* HOO Review & Decision Panel */}
                <div className="hoo-review-panel">
                  <div className="hoo-review-head">
                    <h3>HOO Review & Decision</h3>
                    {selectedTask.submittedForReviewAt && (
                      <small className="tabular-nums">
                        Submitted for review:{" "}
                        {formatTaskTimestamp(selectedTask.submittedForReviewAt)}
                      </small>
                    )}
                  </div>
                  {selectedTask.reviewDecision && (
                    <div className="hoo-last-decision">
                      <strong>Last decision: {selectedTask.reviewDecision.decision}</strong>
                      <span>
                        By {selectedTask.reviewDecision.reviewedBy} on{" "}
                        {formatTaskTimestamp(selectedTask.reviewDecision.reviewedAt)} — “
                        {selectedTask.reviewDecision.comment}”
                      </span>
                    </div>
                  )}
                  <textarea
                    rows={2}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Add approval note, revision instructions, or rejection reason..."
                  />
                  <div className="hoo-review-actions">
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={submitting}
                      onClick={() => void handleReviewAction("approve")}
                    >
                      <CheckCircle2 size={14} /> Approve & Complete
                    </button>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={submitting}
                      onClick={() => void handleReviewAction("request_changes")}
                    >
                      <RotateCcw size={14} /> Request Revisions
                    </button>
                    <button
                      type="button"
                      className="button hoo-btn-danger"
                      disabled={submitting}
                      onClick={() => void handleReviewAction("reject")}
                    >
                      <XCircle size={14} /> Reject
                    </button>
                    {(selectedTask.status === "Completed" ||
                      selectedTask.status === "Rejected") && (
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={submitting}
                        onClick={() => void handleReviewAction("reopen")}
                      >
                        Reopen Task
                      </button>
                    )}
                  </div>
                </div>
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
                    <p className="hoo-muted-note">No comments on this task yet.</p>
                  )}
                </div>
                <form className="hoo-comment-form" onSubmit={handlePostComment}>
                  <input
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Post operational guidance or feedback to assignees..."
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
              {confirmDeleteId === selectedTask.id ? (
                <div className="hoo-delete-confirm">
                  <span>Permanently delete {selectedTask.id}?</span>
                  <button
                    type="button"
                    className="button button-secondary hoo-btn-sm"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button hoo-btn-danger hoo-btn-sm"
                    disabled={submitting}
                    onClick={() => void handleDeleteTask(selectedTask.id)}
                  >
                    Confirm Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="button button-secondary hoo-btn-sm"
                  onClick={() => setConfirmDeleteId(selectedTask.id)}
                >
                  <Trash2 size={13} /> Delete Task
                </button>
              )}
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
