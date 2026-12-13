import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyToken } from "./auth";
import { CrewDomainError } from "./crew-db";

export const crewRoleSchema = z.enum([
  "ceo",
  "hoo",
  "finance",
  "technical",
  "production",
  "admin",
  "administrationEmployee",
  "hr",
  "employee",
]);

export type CrewActorRole = z.infer<typeof crewRoleSchema>;

export interface CrewActor {
  name: string;
  role: CrewActorRole;
}

const ROLE_DISPLAY_TO_KEY: Record<string, CrewActorRole> = {
  "ceo / founder manager": "ceo",
  ceo: "ceo",
  "head of operations": "hoo",
  hoo: "hoo",
  "finance officer": "finance",
  finance: "finance",
  "production manager": "production",
  production: "production",
  "technical employee": "technical",
  technical: "technical",
  "system administrator": "admin",
  admin: "admin",
  "administration employee": "administrationEmployee",
  administrationemployee: "administrationEmployee",
  "hr manager": "hr",
  hr: "hr",
  employee: "employee",
};

function normalizeRole(raw?: string | null): CrewActorRole {
  if (!raw) return "hoo";
  const direct = crewRoleSchema.safeParse(raw);
  if (direct.success) return direct.data;
  const mapped = ROLE_DISPLAY_TO_KEY[raw.trim().toLowerCase()];
  return mapped ?? "employee";
}

export async function resolveCrewActor(
  req: NextRequest,
  bodyActor?: { name?: string; role?: string },
): Promise<CrewActor> {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && token !== "cmcs-demo-access-token") {
      try {
        const payload = await verifyToken(token);
        return {
          name: req.headers.get("x-cmcs-actor") || bodyActor?.name || payload.email,
          role: normalizeRole(payload.roleName),
        };
      } catch {
        // Fall through to demo header check
      }
    }
  }
  const rawRole = req.headers.get("x-cmcs-role") || bodyActor?.role || "hoo";
  return {
    name: req.headers.get("x-cmcs-actor") || bodyActor?.name || "Wali Khan",
    role: normalizeRole(rawRole),
  };
}

export function requireRole(actor: CrewActor, allowed: CrewActorRole[], actionLabel: string) {
  if (!allowed.includes(actor.role)) {
    throw new CrewDomainError(
      403,
      "FORBIDDEN",
      `Role "${actor.role}" is not authorized to ${actionLabel}.`,
    );
  }
}

export function handleCrewApiError(err: unknown, contextLabel: string) {
  if (err instanceof CrewDomainError) {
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
        error: "Duplicate record or invoice number detected.",
      },
      { status: 409 },
    );
  }
  console.error(`${contextLabel} failed:`, err);
  return NextResponse.json(
    {
      success: false,
      code: "INTERNAL_ERROR",
      error: `Failed to ${contextLabel}`,
    },
    { status: 500 },
  );
}
