import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleTaskApiError, resolveTaskActor } from "@/lib/task-auth";
import {
  deleteOperationalTask,
  getOperationalTaskByIdForActor,
  mutateOperationalTask,
} from "@/lib/tasks-db";
import {
  OPERATIONAL_TASK_PRIORITIES,
  OPERATIONAL_TASK_TYPES,
} from "@/lib/tasks-types";

const dateIsoSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format");

const deliverableFileSchema = z.object({
  name: z.string().trim().min(1).max(200),
  size: z.number().nonnegative().max(2 * 1024 * 1024),
  mimeType: z.string().trim().min(1).max(160),
  dataUrl: z.string().min(5),
});

const mutateTaskSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("acknowledge") }),
  z.object({
    action: z.literal("update_progress"),
    progress: z.number().min(0).max(100),
    status: z.enum(["Pending", "In Progress"]).optional(),
    note: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("add_comment"),
    message: z.string().trim().min(1, "Comment cannot be empty").max(2000),
  }),
  z.object({
    action: z.literal("upload_deliverable"),
    file: deliverableFileSchema,
    notes: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("submit_review"),
    note: z.string().trim().max(1500).optional(),
  }),
  z.object({
    action: z.literal("approve"),
    comment: z.string().trim().max(1500).optional(),
  }),
  z.object({
    action: z.literal("request_changes"),
    comment: z.string().trim().min(1, "Revision instructions are required").max(1500),
  }),
  z.object({
    action: z.literal("reject"),
    comment: z.string().trim().min(1, "Rejection reason is required").max(1500),
  }),
  z.object({
    action: z.literal("reopen"),
    comment: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("update_details"),
    title: z.string().trim().min(2).max(240).optional(),
    description: z.string().trim().max(4000).optional(),
    taskType: z.enum(OPERATIONAL_TASK_TYPES).optional(),
    customTypeLabel: z.string().trim().max(120).optional(),
    department: z.string().trim().min(2).max(120).optional(),
    projectId: z.string().trim().max(60).optional(),
    projectName: z.string().trim().max(255).optional(),
    priority: z.enum(OPERATIONAL_TASK_PRIORITIES).optional(),
    startDate: dateIsoSchema.optional(),
    dueDate: dateIsoSchema.optional(),
    assigneeEmployeeIds: z.array(z.string().trim().min(1)).min(1).max(50).optional(),
  }),
]);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const actor = await resolveTaskActor(req);
    const task = await getOperationalTaskByIdForActor(id, actor);
    return NextResponse.json({ success: true, data: task });
  } catch (err) {
    return handleTaskApiError(err, "fetch operational task");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const actor = await resolveTaskActor(req);
    const body = await req.json();

    const parsed = mutateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid task update payload",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const updated = await mutateOperationalTask(id, parsed.data, actor);
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleTaskApiError(err, "update operational task");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const actor = await resolveTaskActor(req);
    await deleteOperationalTask(id, actor);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleTaskApiError(err, "delete operational task");
  }
}
