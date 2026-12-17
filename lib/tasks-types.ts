import { Role } from "./types";

export const OPERATIONAL_TASK_TYPES = [
  "Technical",
  "Production",
  "Photography",
  "Videography",
  "Editing",
  "Administrative",
  "Logistics",
  "Finance",
  "Custom",
] as const;

export type OperationalTaskType = (typeof OPERATIONAL_TASK_TYPES)[number];

export const OPERATIONAL_TASK_STATUSES = [
  "Pending",
  "In Progress",
  "Under Review",
  "Changes Requested",
  "Completed",
  "Rejected",
] as const;

export type OperationalTaskStatus = (typeof OPERATIONAL_TASK_STATUSES)[number];

export const OPERATIONAL_TASK_PRIORITIES = [
  "Low",
  "Medium",
  "High",
  "Urgent",
] as const;

export type OperationalTaskPriority = (typeof OPERATIONAL_TASK_PRIORITIES)[number];

export interface DirectoryEmployeeRecord {
  employeeId: string;
  name: string;
  firstName: string;
  email: string;
  role: string;
  designation: string;
  department: string;
  roleKey: Role;
  employmentType: string;
  status: "Active" | "Inactive";
  source: "postgres" | "directory";
}

export interface TaskAssigneeRecord {
  employeeId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  acknowledgedAt?: string | null;
}

export interface TaskAttachmentRecord {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  dataUrl: string;
  uploadedBy: string;
  uploadedById: string;
  uploadedAt: string;
  kind: "attachment" | "deliverable";
  notes?: string;
}

export interface TaskCommentRecord {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  message: string;
  createdAt: string;
}

export interface TaskHistoryRecord {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  summary: string;
  fromStatus?: OperationalTaskStatus;
  toStatus?: OperationalTaskStatus;
  createdAt: string;
}

export interface TaskReviewDecision {
  decision: "Approved" | "Rejected" | "Changes Requested";
  comment: string;
  reviewedBy: string;
  reviewedById: string;
  reviewedAt: string;
}

export interface OperationalTask {
  id: string;
  taskCode: string;
  title: string;
  description: string;
  taskType: OperationalTaskType;
  customTypeLabel?: string;
  department: string;
  projectId?: string;
  projectName?: string;
  priority: OperationalTaskPriority;
  status: OperationalTaskStatus;
  progress: number;
  startDate: string;
  dueDate: string;
  createdBy: string;
  createdById: string;
  assignees: TaskAssigneeRecord[];
  attachments: TaskAttachmentRecord[];
  deliverables: TaskAttachmentRecord[];
  comments: TaskCommentRecord[];
  history: TaskHistoryRecord[];
  reviewDecision?: TaskReviewDecision;
  submittedForReviewAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskNotificationRecord {
  id: string;
  taskId: string;
  taskTitle: string;
  recipientEmployeeId: string;
  recipientName: string;
  recipientRole: Role | "all";
  title: string;
  detail: string;
  kind:
    | "Task Assigned"
    | "Task Updated"
    | "Task Acknowledged"
    | "Task Submitted"
    | "Task Approved"
    | "Task Revision Requested"
    | "Task Rejected"
    | "Task Comment";
  read: boolean;
  createdAt: string;
}

export interface EmployeeTaskStats {
  employeeId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  totalAssigned: number;
  pending: number;
  inProgress: number;
  underReview: number;
  changesRequested: number;
  completed: number;
  rejected: number;
  overdue: number;
  avgProgress: number;
  onTimeRate: number;
}
