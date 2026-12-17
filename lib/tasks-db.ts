import { randomUUID } from "crypto";
import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { projectsSeed, technicalTasksSeed } from "./dummy-data/mock-data";
import { listEmployeeDirectory, mapRoleLabelToKey } from "./employees-directory";
import { isTaskAssignee, TaskActor } from "./task-auth";
import {
  EmployeeTaskStats,
  OPERATIONAL_TASK_TYPES,
  OperationalTask,
  OperationalTaskPriority,
  OperationalTaskStatus,
  OperationalTaskType,
  TaskAssigneeRecord,
  TaskAttachmentRecord,
  TaskCommentRecord,
  TaskHistoryRecord,
  TaskNotificationRecord,
} from "./tasks-types";

export class TaskDomainError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface OperationalTasksWorkspaceState {
  tasks: OperationalTask[];
  notifications: TaskNotificationRecord[];
  updatedAt: string;
}

const globalForTasks = globalThis as typeof globalThis & {
  __cmcsTasksStore?: OperationalTasksWorkspaceState;
  __cmcsTasksLock?: Promise<unknown>;
};

let pgUnavailable = false;
let pgSeedAttempted = false;

function isPostgresConfigured(): boolean {
  return !pgUnavailable && isDatabaseConfigured();
}

function isConnectionFailure(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === "EAI_AGAIN" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    msg.includes("EAI_AGAIN") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("connect")
  );
}

function withTaskLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = globalForTasks.__cmcsTasksLock ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(fn);
  globalForTasks.__cmcsTasksLock = next.catch(() => undefined);
  return next;
}

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB
const BLOCKED_MIME_PREFIXES = ["text/html", "application/javascript", "text/javascript", "image/svg+xml"];

export function sanitizeTaskFileInput(input: {
  id?: string;
  name: string;
  size: number;
  mimeType: string;
  dataUrl: string;
  notes?: string;
  kind: "attachment" | "deliverable";
  actor: TaskActor;
}): TaskAttachmentRecord {
  const name = input.name.trim().slice(0, 200);
  if (!name) {
    throw new TaskDomainError(400, "INVALID_FILE", "File name is required.");
  }
  const mime = (input.mimeType || "application/octet-stream").trim().toLowerCase();
  if (BLOCKED_MIME_PREFIXES.some((blocked) => mime.includes(blocked))) {
    throw new TaskDomainError(
      400,
      "UNSAFE_FILE_TYPE",
      "HTML, SVG, and executable script files are not permitted as task attachments.",
    );
  }
  if (input.size > MAX_ATTACHMENT_BYTES || input.dataUrl.length > MAX_ATTACHMENT_BYTES * 1.45) {
    throw new TaskDomainError(
      400,
      "FILE_TOO_LARGE",
      `Attachment "${name}" exceeds the 2 MB limit.`,
    );
  }
  const urlTrimmed = input.dataUrl.trim();
  const isSafeDataUrl =
    urlTrimmed.startsWith("data:") &&
    !urlTrimmed.toLowerCase().startsWith("data:text/html") &&
    !urlTrimmed.toLowerCase().startsWith("data:image/svg+xml");
  if (!isSafeDataUrl) {
    throw new TaskDomainError(
      400,
      "INVALID_FILE_PAYLOAD",
      `Attachment "${name}" has an unsupported data encoding.`,
    );
  }

  return {
    id: input.id?.trim() || `TSKF-${randomUUID().slice(0, 8)}`,
    name,
    size: Math.max(0, Math.floor(input.size)),
    mimeType: mime,
    dataUrl: urlTrimmed,
    uploadedBy: input.actor.name,
    uploadedById: input.actor.employeeId,
    uploadedAt: new Date().toISOString(),
    kind: input.kind,
    notes: input.notes?.trim().slice(0, 500) || undefined,
  };
}

function buildSeedTasks(): OperationalTask[] {
  const projectMap = new Map(projectsSeed.map((p) => [p.id, p]));
  const nowIso = "2026-10-10T09:00:00.000Z";

  return technicalTasksSeed.map((seed, idx) => {
    const project = projectMap.get(seed.projectId);
    const isShoaib = seed.assignedTo === "Shoaib Ahmad";
    const assignee: TaskAssigneeRecord = isShoaib
      ? {
          employeeId: "CHN-TECH-001",
          name: "Shoaib Ahmad",
          email: "technical@demo.chinar.tv",
          department: "Technical",
          designation: "Technical Employee",
          acknowledgedAt: seed.status !== "Pending" ? "2026-10-10T10:15:00.000Z" : null,
        }
      : {
          employeeId: "CHN-EMP-001",
          name: seed.assignedTo,
          email: "employee@demo.chinar.tv",
          department: "Production",
          designation: "Employee",
          acknowledgedAt: seed.status !== "Pending" ? "2026-10-10T10:15:00.000Z" : null,
        };

    return {
      id: seed.id,
      taskCode: seed.id,
      title: seed.title,
      description: seed.description,
      taskType: "Technical" as OperationalTaskType,
      department: assignee.department,
      projectId: seed.projectId,
      projectName: project?.name,
      priority: seed.priority,
      status: seed.status,
      progress: seed.progress,
      startDate: "2026-10-10",
      dueDate: seed.dueDate,
      createdBy: "Wali Khan",
      createdById: "CHN-HOO-001",
      assignees: [assignee],
      attachments: [],
      deliverables: [],
      comments: [],
      history: [
        {
          id: `TH-${idx + 1}-1`,
          action: "Created & Assigned",
          actorId: "CHN-HOO-001",
          actorName: "Wali Khan",
          actorRole: "Head of Operations",
          summary: `Task created and assigned to ${assignee.name} (${assignee.department}).`,
          toStatus: "Pending",
          createdAt: nowIso,
        },
      ],
      completedAt: seed.status === "Completed" ? "2026-10-11T16:30:00.000Z" : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });
}

function getTasksMemoryStore(): OperationalTasksWorkspaceState {
  if (!globalForTasks.__cmcsTasksStore) {
    globalForTasks.__cmcsTasksStore = {
      tasks: buildSeedTasks(),
      notifications: [],
      updatedAt: new Date().toISOString(),
    };
  }
  return globalForTasks.__cmcsTasksStore;
}

async function ensureTasksPostgresSeeded(): Promise<void> {
  if (pgSeedAttempted || !isPostgresConfigured()) return;
  pgSeedAttempted = true;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS operational_tasks (
        id VARCHAR(40) PRIMARY KEY,
        task_code VARCHAR(40) UNIQUE NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        task_type VARCHAR(40) NOT NULL DEFAULT 'Custom',
        custom_type_label VARCHAR(120) NOT NULL DEFAULT '',
        department VARCHAR(120) NOT NULL,
        project_id VARCHAR(40),
        project_name VARCHAR(255),
        priority VARCHAR(20) NOT NULL DEFAULT 'Medium',
        status VARCHAR(30) NOT NULL DEFAULT 'Pending',
        progress INTEGER NOT NULL DEFAULT 0,
        start_date DATE NOT NULL,
        due_date DATE NOT NULL,
        created_by VARCHAR(200) NOT NULL,
        created_by_id VARCHAR(40) NOT NULL,
        review_decision JSONB,
        submitted_for_review_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS operational_task_assignees (
        id VARCHAR(60) PRIMARY KEY,
        task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
        employee_id VARCHAR(40) NOT NULL,
        name VARCHAR(200) NOT NULL,
        email VARCHAR(255) NOT NULL,
        department VARCHAR(120) NOT NULL,
        designation VARCHAR(160) NOT NULL,
        acknowledged_at TIMESTAMPTZ
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS operational_task_files (
        id VARCHAR(60) PRIMARY KEY,
        task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
        kind VARCHAR(20) NOT NULL,
        name VARCHAR(255) NOT NULL,
        size BIGINT NOT NULL DEFAULT 0,
        mime_type VARCHAR(160) NOT NULL DEFAULT 'application/octet-stream',
        data_url TEXT NOT NULL,
        uploaded_by VARCHAR(200) NOT NULL,
        uploaded_by_id VARCHAR(40) NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS operational_task_comments (
        id VARCHAR(60) PRIMARY KEY,
        task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
        author_id VARCHAR(40) NOT NULL,
        author_name VARCHAR(200) NOT NULL,
        author_role VARCHAR(120) NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS operational_task_history (
        id VARCHAR(60) PRIMARY KEY,
        task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
        action VARCHAR(80) NOT NULL,
        actor_id VARCHAR(40) NOT NULL,
        actor_name VARCHAR(200) NOT NULL,
        actor_role VARCHAR(120) NOT NULL,
        summary TEXT NOT NULL,
        from_status VARCHAR(30),
        to_status VARCHAR(30),
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS operational_task_notifications (
        id VARCHAR(60) PRIMARY KEY,
        task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
        task_title VARCHAR(255) NOT NULL,
        recipient_employee_id VARCHAR(40) NOT NULL,
        recipient_name VARCHAR(200) NOT NULL,
        recipient_role VARCHAR(40) NOT NULL,
        title VARCHAR(255) NOT NULL,
        detail TEXT NOT NULL,
        kind VARCHAR(40) NOT NULL,
        is_read BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const countRows = await query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM operational_tasks",
    );
    if (Number(countRows[0]?.count ?? 0) === 0) {
      const seeds = buildSeedTasks();
      for (const t of seeds) {
        await persistTaskPg(t);
      }
    }
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnavailable = true;
    } else {
      console.error("Operational tasks Postgres init warning:", err);
    }
  }
}

async function persistTaskPg(task: OperationalTask): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO operational_tasks (
        id, task_code, title, description, task_type, custom_type_label,
        department, project_id, project_name, priority, status, progress,
        start_date, due_date, created_by, created_by_id,
        review_decision, submitted_for_review_at, completed_at, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16,
        $17, $18, $19, $20, $21
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        task_type = EXCLUDED.task_type,
        custom_type_label = EXCLUDED.custom_type_label,
        department = EXCLUDED.department,
        project_id = EXCLUDED.project_id,
        project_name = EXCLUDED.project_name,
        priority = EXCLUDED.priority,
        status = EXCLUDED.status,
        progress = EXCLUDED.progress,
        start_date = EXCLUDED.start_date,
        due_date = EXCLUDED.due_date,
        review_decision = EXCLUDED.review_decision,
        submitted_for_review_at = EXCLUDED.submitted_for_review_at,
        completed_at = EXCLUDED.completed_at,
        updated_at = EXCLUDED.updated_at`,
      [
        task.id,
        task.taskCode,
        task.title,
        task.description,
        task.taskType,
        task.customTypeLabel ?? "",
        task.department,
        task.projectId ?? null,
        task.projectName ?? null,
        task.priority,
        task.status,
        task.progress,
        task.startDate,
        task.dueDate,
        task.createdBy,
        task.createdById,
        task.reviewDecision ? JSON.stringify(task.reviewDecision) : null,
        task.submittedForReviewAt ?? null,
        task.completedAt ?? null,
        task.createdAt,
        task.updatedAt,
      ],
    );

    await client.query("DELETE FROM operational_task_assignees WHERE task_id = $1", [task.id]);
    for (const a of task.assignees) {
      await client.query(
        `INSERT INTO operational_task_assignees (
          id, task_id, employee_id, name, email, department, designation, acknowledged_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          `${task.id}-${a.employeeId}`,
          task.id,
          a.employeeId,
          a.name,
          a.email,
          a.department,
          a.designation,
          a.acknowledgedAt ?? null,
        ],
      );
    }

    await client.query("DELETE FROM operational_task_files WHERE task_id = $1", [task.id]);
    for (const f of [...task.attachments, ...task.deliverables]) {
      await client.query(
        `INSERT INTO operational_task_files (
          id, task_id, kind, name, size, mime_type, data_url, uploaded_by, uploaded_by_id, notes, uploaded_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          f.id,
          task.id,
          f.kind,
          f.name,
          f.size,
          f.mimeType,
          f.dataUrl,
          f.uploadedBy,
          f.uploadedById,
          f.notes ?? "",
          f.uploadedAt,
        ],
      );
    }

    await client.query("DELETE FROM operational_task_comments WHERE task_id = $1", [task.id]);
    for (const c of task.comments) {
      await client.query(
        `INSERT INTO operational_task_comments (
          id, task_id, author_id, author_name, author_role, message, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [c.id, task.id, c.authorId, c.authorName, c.authorRole, c.message, c.createdAt],
      );
    }

    await client.query("DELETE FROM operational_task_history WHERE task_id = $1", [task.id]);
    for (const h of task.history) {
      await client.query(
        `INSERT INTO operational_task_history (
          id, task_id, action, actor_id, actor_name, actor_role, summary, from_status, to_status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          h.id,
          task.id,
          h.action,
          h.actorId,
          h.actorName,
          h.actorRole,
          h.summary,
          h.fromStatus ?? null,
          h.toStatus ?? null,
          h.createdAt,
        ],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client?.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client?.release();
  }
}

async function persistNotificationsPg(records: TaskNotificationRecord[]): Promise<void> {
  if (!isPostgresConfigured() || records.length === 0) return;
  for (const n of records) {
    await query(
      `INSERT INTO operational_task_notifications (
        id, task_id, task_title, recipient_employee_id, recipient_name, recipient_role,
        title, detail, kind, is_read, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (id) DO NOTHING`,
      [
        n.id,
        n.taskId,
        n.taskTitle,
        n.recipientEmployeeId,
        n.recipientName,
        n.recipientRole,
        n.title,
        n.detail,
        n.kind,
        n.read,
        n.createdAt,
      ],
    );
  }
}

async function loadAllTasksFromStorage(): Promise<{
  source: "postgres" | "workspace-store";
  tasks: OperationalTask[];
  notifications: TaskNotificationRecord[];
}> {
  const mem = getTasksMemoryStore();
  if (!isPostgresConfigured()) {
    return {
      source: "workspace-store",
      tasks: mem.tasks,
      notifications: mem.notifications,
    };
  }

  try {
    await ensureTasksPostgresSeeded();
    const [taskRows, assigneeRows, fileRows, commentRows, historyRows, notifRows] =
      await Promise.all([
        query<any>("SELECT * FROM operational_tasks ORDER BY created_at DESC"),
        query<any>("SELECT * FROM operational_task_assignees"),
        query<any>("SELECT * FROM operational_task_files ORDER BY uploaded_at ASC"),
        query<any>("SELECT * FROM operational_task_comments ORDER BY created_at ASC"),
        query<any>("SELECT * FROM operational_task_history ORDER BY created_at ASC"),
        query<any>("SELECT * FROM operational_task_notifications ORDER BY created_at DESC LIMIT 200"),
      ]);

    const tasks: OperationalTask[] = taskRows.map((r) => {
      const tAssignees: TaskAssigneeRecord[] = assigneeRows
        .filter((a) => a.task_id === r.id)
        .map((a) => ({
          employeeId: a.employee_id,
          name: a.name,
          email: a.email,
          department: a.department,
          designation: a.designation,
          acknowledgedAt: a.acknowledged_at
            ? new Date(a.acknowledged_at).toISOString()
            : null,
        }));
      const tFiles: TaskAttachmentRecord[] = fileRows
        .filter((f) => f.task_id === r.id)
        .map((f) => ({
          id: f.id,
          name: f.name,
          size: Number(f.size ?? 0),
          mimeType: f.mime_type,
          dataUrl: f.data_url,
          uploadedBy: f.uploaded_by,
          uploadedById: f.uploaded_by_id,
          uploadedAt: new Date(f.uploaded_at).toISOString(),
          kind: f.kind,
          notes: f.notes || undefined,
        }));
      const tComments: TaskCommentRecord[] = commentRows
        .filter((c) => c.task_id === r.id)
        .map((c) => ({
          id: c.id,
          authorId: c.author_id,
          authorName: c.author_name,
          authorRole: c.author_role,
          message: c.message,
          createdAt: new Date(c.created_at).toISOString(),
        }));
      const tHistory: TaskHistoryRecord[] = historyRows
        .filter((h) => h.task_id === r.id)
        .map((h) => ({
          id: h.id,
          action: h.action,
          actorId: h.actor_id,
          actorName: h.actor_name,
          actorRole: h.actor_role,
          summary: h.summary,
          fromStatus: h.from_status || undefined,
          toStatus: h.to_status || undefined,
          createdAt: new Date(h.created_at).toISOString(),
        }));

      return {
        id: r.id,
        taskCode: r.task_code,
        title: r.title,
        description: r.description ?? "",
        taskType: (OPERATIONAL_TASK_TYPES.includes(r.task_type)
          ? r.task_type
          : "Custom") as OperationalTaskType,
        customTypeLabel: r.custom_type_label || undefined,
        department: r.department,
        projectId: r.project_id || undefined,
        projectName: r.project_name || undefined,
        priority: r.priority as OperationalTaskPriority,
        status: r.status as OperationalTaskStatus,
        progress: Number(r.progress ?? 0),
        startDate: String(r.start_date).slice(0, 10),
        dueDate: String(r.due_date).slice(0, 10),
        createdBy: r.created_by,
        createdById: r.created_by_id,
        assignees: tAssignees,
        attachments: tFiles.filter((f) => f.kind === "attachment"),
        deliverables: tFiles.filter((f) => f.kind === "deliverable"),
        comments: tComments,
        history: tHistory,
        reviewDecision: r.review_decision || undefined,
        submittedForReviewAt: r.submitted_for_review_at
          ? new Date(r.submitted_for_review_at).toISOString()
          : undefined,
        completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : undefined,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      };
    });

    const notifications: TaskNotificationRecord[] = notifRows.map((n) => ({
      id: n.id,
      taskId: n.task_id,
      taskTitle: n.task_title,
      recipientEmployeeId: n.recipient_employee_id,
      recipientName: n.recipient_name,
      recipientRole: n.recipient_role,
      title: n.title,
      detail: n.detail,
      kind: n.kind,
      read: Boolean(n.is_read),
      createdAt: new Date(n.created_at).toISOString(),
    }));

    mem.tasks = tasks;
    mem.notifications = notifications;

    return { source: "postgres", tasks, notifications };
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnavailable = true;
      return {
        source: "workspace-store",
        tasks: mem.tasks,
        notifications: mem.notifications,
      };
    }
    throw err;
  }
}

export async function computeEmployeeTaskStats(
  tasks: OperationalTask[],
): Promise<EmployeeTaskStats[]> {
  const { employees } = await listEmployeeDirectory({ includeExecutive: false });
  const todayIso = new Date().toISOString().slice(0, 10);

  return employees
    .filter((emp) => emp.roleKey !== "hoo")
    .map((emp) => {
      const empTasks = tasks.filter((t) =>
        t.assignees.some(
          (a) =>
            a.employeeId.toLowerCase() === emp.employeeId.toLowerCase() ||
            a.email.toLowerCase() === emp.email.toLowerCase(),
        ),
      );
      const totalAssigned = empTasks.length;
      const pending = empTasks.filter((t) => t.status === "Pending").length;
      const inProgress = empTasks.filter((t) => t.status === "In Progress").length;
      const underReview = empTasks.filter((t) => t.status === "Under Review").length;
      const changesRequested = empTasks.filter(
        (t) => t.status === "Changes Requested",
      ).length;
      const completedTasks = empTasks.filter((t) => t.status === "Completed");
      const completed = completedTasks.length;
      const rejected = empTasks.filter((t) => t.status === "Rejected").length;
      const overdue = empTasks.filter(
        (t) =>
          t.status !== "Completed" &&
          t.status !== "Rejected" &&
          t.dueDate < todayIso,
      ).length;
      const avgProgress = totalAssigned
        ? Math.round(
            empTasks.reduce((sum, t) => sum + t.progress, 0) / totalAssigned,
          )
        : 0;
      const onTimeCompleted = completedTasks.filter((t) => {
        const doneDate = (t.completedAt ?? t.updatedAt).slice(0, 10);
        return doneDate <= t.dueDate;
      }).length;
      const onTimeRate = completed
        ? Math.round((onTimeCompleted / completed) * 100)
        : 100;

      return {
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        department: emp.department,
        designation: emp.designation,
        totalAssigned,
        pending,
        inProgress,
        underReview,
        changesRequested,
        completed,
        rejected,
        overdue,
        avgProgress,
        onTimeRate,
      };
    });
}

export async function listOperationalTasksForActor(actor: TaskActor): Promise<{
  source: "postgres" | "workspace-store";
  tasks: OperationalTask[];
  employeeStats: EmployeeTaskStats[];
}> {
  const loaded = await loadAllTasksFromStorage();
  if (actor.role === "hoo") {
    const employeeStats = await computeEmployeeTaskStats(loaded.tasks);
    return {
      source: loaded.source,
      tasks: loaded.tasks,
      employeeStats,
    };
  }

  // Strictly enforce authorization: non-HOO employees see ONLY tasks assigned to them
  const authorized = loaded.tasks.filter((t) => isTaskAssignee(t.assignees, actor));
  return {
    source: loaded.source,
    tasks: authorized,
    employeeStats: [],
  };
}

export async function getOperationalTaskByIdForActor(
  taskId: string,
  actor: TaskActor,
): Promise<OperationalTask> {
  const loaded = await loadAllTasksFromStorage();
  const task = loaded.tasks.find((t) => t.id === taskId);
  if (!task) {
    throw new TaskDomainError(404, "TASK_NOT_FOUND", `Task ${taskId} was not found.`);
  }
  if (actor.role !== "hoo" && !isTaskAssignee(task.assignees, actor)) {
    throw new TaskDomainError(
      403,
      "FORBIDDEN",
      "You are not authorized to access this task.",
    );
  }
  return task;
}

export interface CreateOperationalTaskInput {
  title: string;
  description: string;
  taskType: OperationalTaskType;
  customTypeLabel?: string;
  department: string;
  projectId?: string;
  projectName?: string;
  priority: OperationalTaskPriority;
  startDate: string;
  dueDate: string;
  assigneeEmployeeIds: string[];
  attachments?: Array<{
    name: string;
    size: number;
    mimeType: string;
    dataUrl: string;
  }>;
}

export async function createOperationalTask(
  input: CreateOperationalTaskInput,
  actor: TaskActor,
): Promise<{
  task: OperationalTask;
  notifications: TaskNotificationRecord[];
}> {
  if (actor.role !== "hoo") {
    throw new TaskDomainError(
      403,
      "FORBIDDEN",
      "Only Head of Operations can create and assign operational tasks.",
    );
  }
  if (input.dueDate < input.startDate) {
    throw new TaskDomainError(
      400,
      "INVALID_DATE_RANGE",
      "Due date must be on or after the start date.",
    );
  }

  return withTaskLock(async () => {
    const loaded = await loadAllTasksFromStorage();
    const { employees } = await listEmployeeDirectory({ includeExecutive: true });

    const uniqueIds = Array.from(new Set(input.assigneeEmployeeIds.map((id) => id.trim()).filter(Boolean)));
    const resolvedAssignees: TaskAssigneeRecord[] = uniqueIds.map((empId) => {
      const found = employees.find(
        (e) =>
          e.employeeId.toLowerCase() === empId.toLowerCase() ||
          e.email.toLowerCase() === empId.toLowerCase(),
      );
      if (!found) {
        throw new TaskDomainError(
          400,
          "INVALID_ASSIGNEE",
          `Employee "${empId}" was not found in the active CMCS Employee Directory.`,
        );
      }
      return {
        employeeId: found.employeeId,
        name: found.name,
        email: found.email,
        department: found.department,
        designation: found.designation,
        acknowledgedAt: null,
      };
    });

    if (resolvedAssignees.length === 0) {
      throw new TaskDomainError(
        400,
        "ASSIGNEE_REQUIRED",
        "Select at least one employee from the Employee Directory.",
      );
    }

    const seq =
      loaded.tasks.reduce((max, t) => {
        const m = t.id.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0) + 1;
    const taskId = `TSK-OPS-${String(seq).padStart(3, "0")}`;
    const nowIso = new Date().toISOString();

    const attachments = (input.attachments ?? []).map((f) =>
      sanitizeTaskFileInput({
        ...f,
        kind: "attachment",
        actor,
      }),
    );

    const assigneeNames = resolvedAssignees.map((a) => a.name).join(", ");
    const task: OperationalTask = {
      id: taskId,
      taskCode: taskId,
      title: input.title.trim(),
      description: input.description.trim(),
      taskType: input.taskType,
      customTypeLabel:
        input.taskType === "Custom" ? input.customTypeLabel?.trim() || "Custom" : undefined,
      department: input.department.trim(),
      projectId: input.projectId?.trim() || undefined,
      projectName: input.projectName?.trim() || undefined,
      priority: input.priority,
      status: "Pending",
      progress: 0,
      startDate: input.startDate,
      dueDate: input.dueDate,
      createdBy: actor.name,
      createdById: actor.employeeId,
      assignees: resolvedAssignees,
      attachments,
      deliverables: [],
      comments: [],
      history: [
        {
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Created & Assigned",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: actor.designation || "Head of Operations",
          summary: `Assigned ${input.taskType} task (${input.department}) to ${assigneeNames}. Due ${input.dueDate}.`,
          toStatus: "Pending",
          createdAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const newNotifications: TaskNotificationRecord[] = resolvedAssignees.map((assignee) => {
      const dirEmp = employees.find((e) => e.employeeId === assignee.employeeId);
      const roleKey = dirEmp?.roleKey ?? mapRoleLabelToKey(assignee.designation, assignee.department);
      return {
        id: `TNTF-${randomUUID().slice(0, 8)}`,
        taskId: task.id,
        taskTitle: task.title,
        recipientEmployeeId: assignee.employeeId,
        recipientName: assignee.name,
        recipientRole: roleKey,
        title: `New ${task.taskType} task assigned`,
        detail: `${task.id}: "${task.title}" (${task.priority} priority · Due ${task.dueDate}) assigned by ${actor.name}.`,
        kind: "Task Assigned",
        read: false,
        createdAt: nowIso,
      };
    });

    const mem = getTasksMemoryStore();
    mem.tasks = [task, ...mem.tasks];
    mem.notifications = [...newNotifications, ...mem.notifications];
    mem.updatedAt = nowIso;

    if (isPostgresConfigured()) {
      await persistTaskPg(task);
      await persistNotificationsPg(newNotifications);
    }

    return { task, notifications: newNotifications };
  });
}

export type TaskMutationPayload =
  | { action: "acknowledge" }
  | { action: "update_progress"; progress: number; status?: "Pending" | "In Progress"; note?: string }
  | { action: "add_comment"; message: string }
  | {
      action: "upload_deliverable";
      file: { name: string; size: number; mimeType: string; dataUrl: string };
      notes?: string;
    }
  | { action: "submit_review"; note?: string }
  | { action: "approve"; comment?: string }
  | { action: "request_changes"; comment: string }
  | { action: "reject"; comment: string }
  | { action: "reopen"; comment?: string }
  | {
      action: "update_details";
      title?: string;
      description?: string;
      taskType?: OperationalTaskType;
      customTypeLabel?: string;
      department?: string;
      projectId?: string;
      projectName?: string;
      priority?: OperationalTaskPriority;
      startDate?: string;
      dueDate?: string;
      assigneeEmployeeIds?: string[];
    };

export async function mutateOperationalTask(
  taskId: string,
  payload: TaskMutationPayload,
  actor: TaskActor,
): Promise<{
  task: OperationalTask;
  notifications: TaskNotificationRecord[];
}> {
  return withTaskLock(async () => {
    const loaded = await loadAllTasksFromStorage();
    const existing = loaded.tasks.find((t) => t.id === taskId);
    if (!existing) {
      throw new TaskDomainError(404, "TASK_NOT_FOUND", `Task ${taskId} was not found.`);
    }

    const isHoo = actor.role === "hoo";
    const isAssigned = isTaskAssignee(existing.assignees, actor);

    const hooOnlyActions = new Set([
      "approve",
      "request_changes",
      "reject",
      "reopen",
      "update_details",
    ]);
    const employeeActions = new Set([
      "acknowledge",
      "update_progress",
      "upload_deliverable",
      "submit_review",
    ]);

    if (hooOnlyActions.has(payload.action) && !isHoo) {
      throw new TaskDomainError(
        403,
        "FORBIDDEN",
        `Only Head of Operations can perform "${payload.action}".`,
      );
    }
    if (employeeActions.has(payload.action) && !isAssigned) {
      throw new TaskDomainError(
        403,
        "FORBIDDEN",
        "Only assigned employees on this task can perform this update.",
      );
    }
    if (payload.action === "add_comment" && !isHoo && !isAssigned) {
      throw new TaskDomainError(
        403,
        "FORBIDDEN",
        "You are not authorized to comment on this task.",
      );
    }

    const nowIso = new Date().toISOString();
    const { employees } = await listEmployeeDirectory({ includeExecutive: true });
    let nextTask: OperationalTask = {
      ...existing,
      assignees: existing.assignees.map((a) => ({ ...a })),
      attachments: [...existing.attachments],
      deliverables: [...existing.deliverables],
      comments: [...existing.comments],
      history: [...existing.history],
      updatedAt: nowIso,
    };
    const newNotifications: TaskNotificationRecord[] = [];

    const notifyAssignees = (
      kind: TaskNotificationRecord["kind"],
      title: string,
      detail: string,
    ) => {
      for (const a of nextTask.assignees) {
        const dirEmp = employees.find((e) => e.employeeId === a.employeeId);
        newNotifications.push({
          id: `TNTF-${randomUUID().slice(0, 8)}`,
          taskId: nextTask.id,
          taskTitle: nextTask.title,
          recipientEmployeeId: a.employeeId,
          recipientName: a.name,
          recipientRole:
            dirEmp?.roleKey ?? mapRoleLabelToKey(a.designation, a.department),
          title,
          detail,
          kind,
          read: false,
          createdAt: nowIso,
        });
      }
    };

    const notifyHoo = (
      kind: TaskNotificationRecord["kind"],
      title: string,
      detail: string,
    ) => {
      newNotifications.push({
        id: `TNTF-${randomUUID().slice(0, 8)}`,
        taskId: nextTask.id,
        taskTitle: nextTask.title,
        recipientEmployeeId: nextTask.createdById || "CHN-HOO-001",
        recipientName: nextTask.createdBy || "Wali Khan",
        recipientRole: "hoo",
        title,
        detail,
        kind,
        read: false,
        createdAt: nowIso,
      });
    };

    switch (payload.action) {
      case "acknowledge": {
        nextTask.assignees = nextTask.assignees.map((a) => {
          const matches =
            a.employeeId.toLowerCase() === actor.employeeId.toLowerCase() ||
            a.email.toLowerCase() === actor.email.toLowerCase() ||
            a.name.toLowerCase() === actor.name.toLowerCase();
          return matches && !a.acknowledgedAt ? { ...a, acknowledgedAt: nowIso } : a;
        });
        const prevStatus = nextTask.status;
        if (nextTask.status === "Pending") {
          nextTask.status = "In Progress";
        }
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Acknowledged",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: actor.designation,
          summary: `${actor.name} acknowledged the assignment.`,
          fromStatus: prevStatus,
          toStatus: nextTask.status,
          createdAt: nowIso,
        });
        notifyHoo(
          "Task Acknowledged",
          `Task acknowledged by ${actor.name}`,
          `${nextTask.id}: "${nextTask.title}" was acknowledged by ${actor.name}.`,
        );
        break;
      }

      case "update_progress": {
        if (nextTask.status === "Completed" || nextTask.status === "Rejected") {
          throw new TaskDomainError(
            400,
            "TASK_LOCKED",
            `Cannot update progress when task is ${nextTask.status}.`,
          );
        }
        const pct = Math.min(100, Math.max(0, Math.round(payload.progress)));
        const prevStatus = nextTask.status;
        let targetStatus = payload.status ?? nextTask.status;
        if (!payload.status) {
          if (pct > 0 && (nextTask.status === "Pending" || nextTask.status === "Changes Requested")) {
            targetStatus = "In Progress";
          } else if (pct === 0 && nextTask.status === "In Progress") {
            targetStatus = "Pending";
          }
        }
        nextTask.progress = pct;
        nextTask.status = targetStatus;
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Progress Updated",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: actor.designation,
          summary: `${actor.name} updated progress to ${pct}%${payload.note?.trim() ? ` — ${payload.note.trim()}` : ""}.`,
          fromStatus: prevStatus,
          toStatus: nextTask.status,
          createdAt: nowIso,
        });
        break;
      }

      case "add_comment": {
        const msg = payload.message.trim();
        if (!msg) {
          throw new TaskDomainError(400, "EMPTY_COMMENT", "Comment text cannot be empty.");
        }
        nextTask.comments.push({
          id: `TCMT-${randomUUID().slice(0, 8)}`,
          authorId: actor.employeeId,
          authorName: actor.name,
          authorRole: isHoo ? "Head of Operations" : actor.designation,
          message: msg,
          createdAt: nowIso,
        });
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Comment Added",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: isHoo ? "Head of Operations" : actor.designation,
          summary: `${actor.name} commented: "${msg.slice(0, 100)}${msg.length > 100 ? "…" : ""}"`,
          createdAt: nowIso,
        });
        if (isHoo) {
          notifyAssignees(
            "Task Comment",
            `New comment from HOO on ${nextTask.id}`,
            `${actor.name} commented on "${nextTask.title}": ${msg.slice(0, 120)}`,
          );
        } else {
          notifyHoo(
            "Task Comment",
            `New comment from ${actor.name} on ${nextTask.id}`,
            `${actor.name} commented on "${nextTask.title}": ${msg.slice(0, 120)}`,
          );
        }
        break;
      }

      case "upload_deliverable": {
        const deliverable = sanitizeTaskFileInput({
          ...payload.file,
          notes: payload.notes,
          kind: "deliverable",
          actor,
        });
        nextTask.deliverables.push(deliverable);
        if (nextTask.status === "Pending" || nextTask.status === "Changes Requested") {
          nextTask.status = "In Progress";
        }
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Deliverable Uploaded",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: actor.designation,
          summary: `${actor.name} uploaded deliverable "${deliverable.name}".`,
          createdAt: nowIso,
        });
        notifyHoo(
          "Task Updated",
          `Deliverable uploaded for ${nextTask.id}`,
          `${actor.name} uploaded "${deliverable.name}" on "${nextTask.title}".`,
        );
        break;
      }

      case "submit_review": {
        if (nextTask.status === "Completed") {
          throw new TaskDomainError(400, "ALREADY_COMPLETED", "Task is already completed.");
        }
        const prevStatus = nextTask.status;
        nextTask.status = "Under Review";
        nextTask.progress = Math.max(nextTask.progress, 90);
        nextTask.submittedForReviewAt = nowIso;
        if (payload.note?.trim()) {
          nextTask.comments.push({
            id: `TCMT-${randomUUID().slice(0, 8)}`,
            authorId: actor.employeeId,
            authorName: actor.name,
            authorRole: actor.designation,
            message: `[Submitted for Review] ${payload.note.trim()}`,
            createdAt: nowIso,
          });
        }
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Submitted for Review",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: actor.designation,
          summary: `${actor.name} submitted task for HOO review.`,
          fromStatus: prevStatus,
          toStatus: "Under Review",
          createdAt: nowIso,
        });
        notifyHoo(
          "Task Submitted",
          `${nextTask.id} submitted for review`,
          `${actor.name} submitted "${nextTask.title}" for HOO review.`,
        );
        break;
      }

      case "approve": {
        const prevStatus = nextTask.status;
        const note = payload.comment?.trim() || "Approved and marked complete.";
        nextTask.status = "Completed";
        nextTask.progress = 100;
        nextTask.completedAt = nowIso;
        nextTask.reviewDecision = {
          decision: "Approved",
          comment: note,
          reviewedBy: actor.name,
          reviewedById: actor.employeeId,
          reviewedAt: nowIso,
        };
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Approved & Completed",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: "Head of Operations",
          summary: `${actor.name} approved and completed the task${payload.comment?.trim() ? `: ${payload.comment.trim()}` : "."}`,
          fromStatus: prevStatus,
          toStatus: "Completed",
          createdAt: nowIso,
        });
        notifyAssignees(
          "Task Approved",
          `${nextTask.id} approved`,
          `${actor.name} approved "${nextTask.title}" as Completed.`,
        );
        break;
      }

      case "request_changes": {
        const note = payload.comment.trim();
        if (!note) {
          throw new TaskDomainError(
            400,
            "COMMENT_REQUIRED",
            "Please provide revision instructions when requesting changes.",
          );
        }
        const prevStatus = nextTask.status;
        nextTask.status = "Changes Requested";
        nextTask.progress = Math.min(nextTask.progress, 85);
        nextTask.reviewDecision = {
          decision: "Changes Requested",
          comment: note,
          reviewedBy: actor.name,
          reviewedById: actor.employeeId,
          reviewedAt: nowIso,
        };
        nextTask.comments.push({
          id: `TCMT-${randomUUID().slice(0, 8)}`,
          authorId: actor.employeeId,
          authorName: actor.name,
          authorRole: "Head of Operations",
          message: `[Revision Requested] ${note}`,
          createdAt: nowIso,
        });
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Changes Requested",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: "Head of Operations",
          summary: `${actor.name} requested revisions: ${note}`,
          fromStatus: prevStatus,
          toStatus: "Changes Requested",
          createdAt: nowIso,
        });
        notifyAssignees(
          "Task Revision Requested",
          `Revisions requested on ${nextTask.id}`,
          `${actor.name} requested revisions on "${nextTask.title}": ${note}`,
        );
        break;
      }

      case "reject": {
        const note = payload.comment.trim();
        if (!note) {
          throw new TaskDomainError(
            400,
            "COMMENT_REQUIRED",
            "Please provide a reason when rejecting a task.",
          );
        }
        const prevStatus = nextTask.status;
        nextTask.status = "Rejected";
        nextTask.reviewDecision = {
          decision: "Rejected",
          comment: note,
          reviewedBy: actor.name,
          reviewedById: actor.employeeId,
          reviewedAt: nowIso,
        };
        nextTask.comments.push({
          id: `TCMT-${randomUUID().slice(0, 8)}`,
          authorId: actor.employeeId,
          authorName: actor.name,
          authorRole: "Head of Operations",
          message: `[Rejected] ${note}`,
          createdAt: nowIso,
        });
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Rejected",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: "Head of Operations",
          summary: `${actor.name} rejected the submission: ${note}`,
          fromStatus: prevStatus,
          toStatus: "Rejected",
          createdAt: nowIso,
        });
        notifyAssignees(
          "Task Rejected",
          `${nextTask.id} rejected`,
          `${actor.name} rejected "${nextTask.title}": ${note}`,
        );
        break;
      }

      case "reopen": {
        const prevStatus = nextTask.status;
        nextTask.status = "In Progress";
        nextTask.completedAt = undefined;
        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Reopened",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: "Head of Operations",
          summary: `${actor.name} reopened task${payload.comment?.trim() ? `: ${payload.comment.trim()}` : "."}`,
          fromStatus: prevStatus,
          toStatus: "In Progress",
          createdAt: nowIso,
        });
        notifyAssignees(
          "Task Updated",
          `${nextTask.id} reopened`,
          `${actor.name} reopened "${nextTask.title}" for active work.`,
        );
        break;
      }

      case "update_details": {
        const nextStart = payload.startDate ?? nextTask.startDate;
        const nextDue = payload.dueDate ?? nextTask.dueDate;
        if (nextDue < nextStart) {
          throw new TaskDomainError(
            400,
            "INVALID_DATE_RANGE",
            "Due date must be on or after the start date.",
          );
        }
        if (payload.title !== undefined) nextTask.title = payload.title.trim();
        if (payload.description !== undefined) nextTask.description = payload.description.trim();
        if (payload.taskType !== undefined) nextTask.taskType = payload.taskType;
        if (payload.customTypeLabel !== undefined) {
          nextTask.customTypeLabel = payload.customTypeLabel.trim() || undefined;
        }
        if (payload.department !== undefined) nextTask.department = payload.department.trim();
        if (payload.projectId !== undefined) nextTask.projectId = payload.projectId || undefined;
        if (payload.projectName !== undefined) nextTask.projectName = payload.projectName || undefined;
        if (payload.priority !== undefined) nextTask.priority = payload.priority;
        nextTask.startDate = nextStart;
        nextTask.dueDate = nextDue;

        if (payload.assigneeEmployeeIds) {
          const prevMap = new Map(
            nextTask.assignees.map((a) => [a.employeeId.toLowerCase(), a]),
          );
          const uniqueIds = Array.from(new Set(payload.assigneeEmployeeIds));
          const updatedAssignees: TaskAssigneeRecord[] = uniqueIds.map((empId) => {
            const found = employees.find(
              (e) => e.employeeId.toLowerCase() === empId.toLowerCase(),
            );
            if (!found) {
              throw new TaskDomainError(
                400,
                "INVALID_ASSIGNEE",
                `Employee "${empId}" was not found in the active directory.`,
              );
            }
            const existingAssig = prevMap.get(found.employeeId.toLowerCase());
            return {
              employeeId: found.employeeId,
              name: found.name,
              email: found.email,
              department: found.department,
              designation: found.designation,
              acknowledgedAt: existingAssig?.acknowledgedAt ?? null,
            };
          });
          if (updatedAssignees.length === 0) {
            throw new TaskDomainError(400, "ASSIGNEE_REQUIRED", "At least one assignee is required.");
          }
          nextTask.assignees = updatedAssignees;
        }

        nextTask.history.push({
          id: `TH-${randomUUID().slice(0, 8)}`,
          action: "Details Updated",
          actorId: actor.employeeId,
          actorName: actor.name,
          actorRole: "Head of Operations",
          summary: `${actor.name} updated task details or schedule.`,
          createdAt: nowIso,
        });
        notifyAssignees(
          "Task Updated",
          `${nextTask.id} details updated`,
          `${actor.name} updated "${nextTask.title}" (Due ${nextTask.dueDate}).`,
        );
        break;
      }
    }

    const mem = getTasksMemoryStore();
    mem.tasks = mem.tasks.map((t) => (t.id === nextTask.id ? nextTask : t));
    mem.notifications = [...newNotifications, ...mem.notifications];
    mem.updatedAt = nowIso;

    if (isPostgresConfigured()) {
      await persistTaskPg(nextTask);
      await persistNotificationsPg(newNotifications);
    }

    return { task: nextTask, notifications: newNotifications };
  });
}

export async function deleteOperationalTask(
  taskId: string,
  actor: TaskActor,
): Promise<void> {
  if (actor.role !== "hoo") {
    throw new TaskDomainError(
      403,
      "FORBIDDEN",
      "Only Head of Operations can delete operational tasks.",
    );
  }
  return withTaskLock(async () => {
    const loaded = await loadAllTasksFromStorage();
    if (!loaded.tasks.some((t) => t.id === taskId)) {
      throw new TaskDomainError(404, "TASK_NOT_FOUND", `Task ${taskId} was not found.`);
    }
    const mem = getTasksMemoryStore();
    mem.tasks = mem.tasks.filter((t) => t.id !== taskId);
    mem.notifications = mem.notifications.filter((n) => n.taskId !== taskId);
    mem.updatedAt = new Date().toISOString();

    if (isPostgresConfigured()) {
      await query("DELETE FROM operational_tasks WHERE id = $1", [taskId]);
    }
  });
}

export async function listTaskNotificationsForActor(
  actor: TaskActor,
): Promise<TaskNotificationRecord[]> {
  const loaded = await loadAllTasksFromStorage();
  const actorId = actor.employeeId.trim().toLowerCase();
  const actorName = actor.name.trim().toLowerCase();

  return loaded.notifications.filter((n) => {
    if (actor.role === "hoo" && n.recipientRole === "hoo") return true;
    if (actorId && n.recipientEmployeeId.trim().toLowerCase() === actorId) return true;
    if (actorName && n.recipientName.trim().toLowerCase() === actorName) return true;
    return false;
  });
}

export async function markTaskNotificationsReadForActor(
  actor: TaskActor,
  notificationId?: string,
): Promise<void> {
  return withTaskLock(async () => {
    const mem = getTasksMemoryStore();
    const actorId = actor.employeeId.trim().toLowerCase();
    const actorName = actor.name.trim().toLowerCase();
    const matchesActor = (n: TaskNotificationRecord) =>
      (actor.role === "hoo" && n.recipientRole === "hoo") ||
      (actorId && n.recipientEmployeeId.trim().toLowerCase() === actorId) ||
      (actorName && n.recipientName.trim().toLowerCase() === actorName);

    mem.notifications = mem.notifications.map((n) => {
      if (!matchesActor(n)) return n;
      if (!notificationId || n.id === notificationId) {
        return { ...n, read: true };
      }
      return n;
    });

    if (isPostgresConfigured()) {
      if (notificationId) {
        await query(
          `UPDATE operational_task_notifications
           SET is_read = true
           WHERE id = $1 AND (recipient_employee_id = $2 OR recipient_role = $3)`,
          [notificationId, actor.employeeId, actor.role],
        );
      } else {
        await query(
          `UPDATE operational_task_notifications
           SET is_read = true
           WHERE recipient_employee_id = $1 OR recipient_role = $2`,
          [actor.employeeId, actor.role],
        );
      }
    }
  });
}
