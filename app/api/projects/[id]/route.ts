import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import {
  addProjectDocument,
  deleteDraftProject,
  getProjectBundle,
  ProjectDomainError,
  transitionProjectWorkflow,
} from "@/lib/projects-db";

const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("submit") }),
  z.object({ action: z.literal("approve"), comment: z.string().max(1000).optional() }),
  z.object({ action: z.literal("request_changes"), comment: z.string().trim().min(1, "Revision comment is required").max(1000) }),
  z.object({ action: z.literal("reject"), comment: z.string().max(1000).optional() }),
  z.object({
    action: z.literal("update_execution"),
    status: z.enum(["Upcoming", "In Progress", "Completed"]),
    progress: z.number().min(0).max(100),
  }),
  z.object({
    action: z.literal("add_document"),
    title: z.string().trim().min(1, "Document title is required").max(255),
    documentType: z.string().trim().min(1).max(80),
    fileRef: z.string().trim().min(1, "File reference or URL is required").max(500),
  }),
]);

function handleProjectError(err: unknown, context: string) {
  if (err instanceof ProjectDomainError) {
    return NextResponse.json(
      { success: false, code: err.code, error: err.message, details: err.details },
      { status: err.status },
    );
  }
  return handleCrewApiError(err, context);
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const bundle = await getProjectBundle(id);
    if (!bundle) {
      return NextResponse.json(
        { success: false, code: "PROJECT_NOT_FOUND", error: `Project ${id} not found.` },
        { status: 404 },
      );
    }
    return NextResponse.json({ success: true, data: bundle });
  } catch (err) {
    return handleProjectError(err, "load project detail");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await resolveCrewActor(req);
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid workflow action",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const d = parsed.data;
    if (d.action === "approve" || d.action === "request_changes" || d.action === "reject") {
      requireRole(actor, ["ceo", "admin"], "approve or reject projects");
    } else if (d.action === "submit") {
      requireRole(actor, ["hoo", "production", "admin", "ceo"], "submit project");
    } else if (d.action === "update_execution") {
      requireRole(actor, ["hoo", "production", "admin", "ceo"], "update project execution");
    } else if (d.action === "add_document") {
      requireRole(actor, ["hoo", "production", "admin", "ceo", "finance"], "attach project document");
      const doc = await addProjectDocument(
        id,
        { title: d.title, documentType: d.documentType, fileRef: d.fileRef },
        actor,
      );
      return NextResponse.json({ success: true, data: doc });
    }

    const updated = await transitionProjectWorkflow(id, d, actor);
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleProjectError(err, "transition project workflow");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(actor, ["hoo", "admin", "ceo"], "delete project");
    const { id } = await context.params;
    await deleteDraftProject(id, actor);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleProjectError(err, "delete project");
  }
}
