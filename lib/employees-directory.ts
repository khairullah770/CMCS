import { isDatabaseConfigured, query } from "./db";
import { users } from "./dummy-data/mock-data";
import { DirectoryEmployeeRecord } from "./tasks-types";
import { Role } from "./types";

const globalForDirectory = globalThis as typeof globalThis & {
  __cmcsRegisteredEmployees?: DirectoryEmployeeRecord[];
};

const ROLE_NAME_TO_KEY: Record<string, Role> = {
  "ceo / founder manager": "ceo",
  ceo: "ceo",
  "head of operations": "hoo",
  hoo: "hoo",
  "production manager": "production",
  production: "production",
  "technical employee": "technical",
  technical: "technical",
  "finance officer": "finance",
  finance: "finance",
  "hr manager": "hr",
  hr: "hr",
  "system administrator": "admin",
  admin: "admin",
  "administration employee": "administrationEmployee",
  administrationemployee: "administrationEmployee",
  employee: "employee",
};

export function mapRoleLabelToKey(roleLabel?: string | null, department?: string | null): Role {
  const key = (roleLabel ?? "").trim().toLowerCase();
  if (ROLE_NAME_TO_KEY[key]) return ROLE_NAME_TO_KEY[key];
  const dept = (department ?? "").trim().toLowerCase();
  if (dept.includes("technical")) return "technical";
  if (dept.includes("production")) return "production";
  if (dept.includes("finance")) return "finance";
  if (dept.includes("hr") || dept.includes("human")) return "hr";
  if (dept.includes("oper")) return "hoo";
  if (dept.includes("exec")) return "ceo";
  return "employee";
}

function getBaseDirectoryRecords(): DirectoryEmployeeRecord[] {
  const seedList = (Object.entries(users) as [Role, (typeof users)[Role]][]).map(
    ([roleKey, u]) => ({
      employeeId: u.employeeId,
      name: u.name,
      firstName: u.firstName,
      email: u.email,
      role: u.role,
      designation: u.role,
      department: u.department,
      roleKey,
      employmentType: "Full-time",
      status: "Active" as const,
      source: "directory" as const,
    }),
  );

  const registered = globalForDirectory.__cmcsRegisteredEmployees ?? [];
  const byKey = new Map<string, DirectoryEmployeeRecord>();
  for (const emp of seedList) {
    byKey.set(emp.employeeId.toLowerCase(), emp);
  }
  for (const emp of registered) {
    const existing =
      byKey.get(emp.employeeId.toLowerCase()) ??
      Array.from(byKey.values()).find(
        (item) => item.email.toLowerCase() === emp.email.toLowerCase(),
      );
    if (!existing) {
      byKey.set(emp.employeeId.toLowerCase(), emp);
    }
  }
  return Array.from(byKey.values()).sort((a, b) =>
    a.department.localeCompare(b.department) || a.name.localeCompare(b.name),
  );
}

export async function listEmployeeDirectory(options?: {
  department?: string;
  includeExecutive?: boolean;
}): Promise<{
  source: "postgres" | "directory";
  employees: DirectoryEmployeeRecord[];
  departments: string[];
}> {
  let employees: DirectoryEmployeeRecord[] = [];
  let source: "postgres" | "directory" = "directory";

  if (isDatabaseConfigured()) {
    try {
      const rows = await query<{
        employee_id: string;
        email: string;
        first_name: string;
        full_name: string;
        status: string;
        employment_type: string;
        role_name: string;
        department_name: string;
      }>(
        `SELECT u.employee_id, u.email, u.first_name, u.full_name, u.status, u.employment_type,
                r.name AS role_name, d.name AS department_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         JOIN departments d ON d.id = u.department_id
         WHERE u.deleted_at IS NULL
         ORDER BY d.name ASC, u.full_name ASC`,
      );
      if (rows.length > 0) {
        source = "postgres";
        employees = rows.map((r) => ({
          employeeId: r.employee_id,
          name: r.full_name,
          firstName: r.first_name,
          email: r.email,
          role: r.role_name,
          designation: r.role_name,
          department: r.department_name,
          roleKey: mapRoleLabelToKey(r.role_name, r.department_name),
          employmentType:
            r.employment_type === "part-time"
              ? "Part-time"
              : r.employment_type === "contract"
                ? "Contract"
                : "Full-time",
          status: r.status === "active" ? "Active" : "Inactive",
          source: "postgres",
        }));
      }
    } catch {
      // Fall back to workspace directory cleanly if DB table is unavailable
    }
  }

  if (employees.length === 0) {
    employees = getBaseDirectoryRecords();
  }

  const activeOnly = employees.filter((e) => e.status === "Active");
  const filteredByRole =
    options?.includeExecutive === false
      ? activeOnly.filter((e) => e.roleKey !== "ceo")
      : activeOnly;

  const departments = Array.from(
    new Set(filteredByRole.map((e) => e.department).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const finalEmployees = options?.department
    ? filteredByRole.filter(
        (e) => e.department.toLowerCase() === options.department!.toLowerCase(),
      )
    : filteredByRole;

  return {
    source,
    employees: finalEmployees,
    departments,
  };
}

export function registerDirectoryEmployee(input: {
  employeeId: string;
  name: string;
  firstName: string;
  email: string;
  role: string;
  designation: string;
  department: string;
  employmentType?: string;
}): DirectoryEmployeeRecord {
  if (!globalForDirectory.__cmcsRegisteredEmployees) {
    globalForDirectory.__cmcsRegisteredEmployees = [];
  }
  const record: DirectoryEmployeeRecord = {
    employeeId: input.employeeId.trim(),
    name: input.name.trim(),
    firstName: input.firstName.trim(),
    email: input.email.trim().toLowerCase(),
    role: input.role.trim(),
    designation: input.designation.trim() || input.role.trim(),
    department: input.department.trim(),
    roleKey: mapRoleLabelToKey(input.role, input.department),
    employmentType: input.employmentType?.trim() || "Full-time",
    status: "Active",
    source: "directory",
  };
  const existingIdx = globalForDirectory.__cmcsRegisteredEmployees.findIndex(
    (e) =>
      e.employeeId.toLowerCase() === record.employeeId.toLowerCase() ||
      e.email.toLowerCase() === record.email.toLowerCase(),
  );
  if (existingIdx >= 0) {
    globalForDirectory.__cmcsRegisteredEmployees[existingIdx] = record;
  } else {
    globalForDirectory.__cmcsRegisteredEmployees.push(record);
  }
  return record;
}
