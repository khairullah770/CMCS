import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "./auth";
import { CrewActorRole, resolveCrewActor } from "./crew-auth";
import { CrewDomainError } from "./crew-db";
import { listEmployeeDirectory, mapRoleLabelToKey } from "./employees-directory";
import { DirectoryEmployeeRecord } from "./tasks-types";
import { TaskDomainError } from "./tasks-db";

export interface TaskActor {
  employeeId: string;
  name: string;
  email: string;
  role: CrewActorRole;
  department: string;
  designation: string;
}

export async function resolveTaskActor(
  req: NextRequest,
  bodyActor?: { name?: string; role?: string; employeeId?: string },
): Promise<TaskActor> {
  const { employees } = await listEmployeeDirectory({ includeExecutive: true });

  const matchFromDirectory = (
    employeeId?: string | null,
    email?: string | null,
    name?: string | null,
    role?: CrewActorRole,
  ): DirectoryEmployeeRecord | undefined => {
    const cleanId = employeeId?.trim().toLowerCase();
    const cleanEmail = email?.trim().toLowerCase();
    const cleanName = name?.trim().toLowerCase();
    return (
      (cleanId && employees.find((e) => e.employeeId.toLowerCase() === cleanId)) ||
      (cleanEmail && employees.find((e) => e.email.toLowerCase() === cleanEmail)) ||
      (cleanName && employees.find((e) => e.name.toLowerCase() === cleanName)) ||
      (role && employees.find((e) => e.roleKey === role)) ||
      undefined
    );
  };

  // Prefer verified JWT token whenever present
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && token !== "cmcs-demo-access-token") {
      try {
        const payload = await verifyToken(token);
        const roleKey = mapRoleLabelToKey(payload.roleName, payload.departmentName);
        const dir = matchFromDirectory(payload.employeeId, payload.email, null, roleKey);
        return {
          employeeId: dir?.employeeId || payload.employeeId,
          name: dir?.name || payload.email,
          email: dir?.email || payload.email,
          role: roleKey,
          department: dir?.department || payload.departmentName,
          designation: dir?.designation || payload.roleName,
        };
      } catch {
        // Fall through to workspace header fallback
      }
    }
  }

  const crewActor = await resolveCrewActor(req, bodyActor);
  const headerEmployeeId = req.headers.get("x-cmcs-employee-id") || bodyActor?.employeeId;
  const headerEmail = req.headers.get("x-cmcs-email");
  const dir = matchFromDirectory(
    headerEmployeeId,
    headerEmail,
    crewActor.name,
    crewActor.role,
  );

  return {
    employeeId: dir?.employeeId || headerEmployeeId || `EMP-${crewActor.role.toUpperCase()}`,
    name: dir?.name || crewActor.name,
    email: dir?.email || headerEmail || "",
    role: crewActor.role,
    department: dir?.department || "Operations",
    designation: dir?.designation || crewActor.role,
  };
}

export function isTaskAssignee(
  assignees: Array<{ employeeId: string; email: string; name: string }>,
  actor: Pick<TaskActor, "employeeId" | "email" | "name">,
): boolean {
  const actorId = actor.employeeId.trim().toLowerCase();
  const actorEmail = actor.email.trim().toLowerCase();
  const actorName = actor.name.trim().toLowerCase();

  return assignees.some((a) => {
    if (actorId && a.employeeId.trim().toLowerCase() === actorId) return true;
    if (actorEmail && a.email.trim().toLowerCase() === actorEmail) return true;
    if (actorName && a.name.trim().toLowerCase() === actorName) return true;
    return false;
  });
}

export function handleTaskApiError(err: unknown, contextLabel: string) {
  if (err instanceof TaskDomainError || err instanceof CrewDomainError) {
    return NextResponse.json(
      {
        success: false,
        code: err.code,
        error: err.message,
        details: err.details,
      },
      { status: err.status },
    );
  }
  const pgCode = (err as { code?: string })?.code;
  if (pgCode === "23505") {
    return NextResponse.json(
      {
        success: false,
        code: "DUPLICATE_RECORD",
        error: "A duplicate record conflict occurred.",
      },
      { status: 409 },
    );
  }
  console.error(`${contextLabel} failed:`, err);
  return NextResponse.json(
    {
      success: false,
      code: "INTERNAL_ERROR",
      error: `Failed to ${contextLabel}.`,
    },
    { status: 500 },
  );
}
