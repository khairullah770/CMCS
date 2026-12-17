import { Role, User } from "./types";

export interface TaskAttachmentDraft {
  name: string;
  size: number;
  mimeType: string;
  dataUrl: string;
}

export const MAX_TASK_FILE_BYTES = 2 * 1024 * 1024;
const BLOCKED_MIMES = [
  "text/html",
  "application/javascript",
  "text/javascript",
  "image/svg+xml",
];

export function buildTaskActorHeaders(user?: Partial<User>, role?: Role | string): HeadersInit {
  const token =
    typeof window !== "undefined" ? window.localStorage.getItem("accessToken") : null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-cmcs-role": String(role || user?.role || "hoo"),
    "x-cmcs-actor": user?.name || "Wali Khan",
  };
  if (user?.employeeId) {
    headers["x-cmcs-employee-id"] = user.employeeId;
  }
  if (user?.email) {
    headers["x-cmcs-email"] = user.email;
  }
  if (token && token !== "cmcs-demo-access-token") {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function readTaskAttachmentFile(file: File): Promise<TaskAttachmentDraft> {
  return new Promise((resolve, reject) => {
    const mime = (file.type || "application/octet-stream").toLowerCase();
    if (BLOCKED_MIMES.some((b) => mime.includes(b))) {
      reject(new Error(`File "${file.name}" has an unsupported or unsafe file type.`));
      return;
    }
    if (file.size > MAX_TASK_FILE_BYTES) {
      reject(new Error(`File "${file.name}" exceeds the 2 MB upload limit.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error(`Could not read file "${file.name}".`));
        return;
      }
      resolve({
        name: file.name,
        size: file.size,
        mimeType: mime,
        dataUrl: reader.result,
      });
    };
    reader.onerror = () => reject(new Error(`Failed reading file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function formatTaskBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTaskDate(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const d = isoDate.length === 10 ? new Date(`${isoDate}T00:00:00`) : new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTaskTimestamp(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function taskStatusSlug(status: string): string {
  return status.toLowerCase().replaceAll(" ", "-");
}

export function emitTasksUpdatedSignal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cmcs-tasks-updated"));
  }
}
