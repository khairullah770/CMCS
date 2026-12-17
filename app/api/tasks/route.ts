import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleTaskApiError, resolveTaskActor } from "@/lib/task-auth";
import { createOperationalTask, listOperationalTasksForActor } from "@/lib/tasks-db";
import {
  OPERATIONAL_TASK_PRIORITIES,
  OPERATIONAL_TASK_TYPES,
} from "@/lib/tasks-types";

const attachmentSchema = z.object({
  name: z.string().trim().min(1).max(200),
  size: z.number().nonnegative().max(2 * 1024 * 1024),
  mimeType: z.string().trim().min(1).max(160),
  dataUrl: z.string().min(5),
});

const dateIsoSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format");

const createTaskSchema = z.object({
  title: z.string().trim().min(2, "Task title is required").max(240),
  description: z.string().trim().max(4000).default(""),
  taskType: z.enum(OPERATIONAL_TASK_TYPES),
  customTypeLabel: z.string().trim().max(120).optional(),
  department: z.string().trim().min(2, "Department is required").max(120),
  projectId: z.string().trim().max(60).optional(),
  projectName: z.string().trim().max(255).optional(),
  priority: z.enum(OPERATIONAL_TASK_PRIORITIES).default("Medium"),
  startDate: dateIsoSchema,
  dueDate: dateIsoSchema,
  assigneeEmployeeIds: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one employee from the directory")
    .max(50),
  attachments: z.array(attachmentSchema).max(10).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const actor = await resolveTaskActor(req);
    const result = await listOperationalTasksForActor(actor);

    const statusFilter = req.nextUrl.searchParams.get("status");
    const departmentFilter = req.nextUrl.searchParams.get("department");
    const typeFilter = req.nextUrl.searchParams.get("taskType");

    const filteredTasks = result.tasks.filter((t) => {
      if (statusFilter && statusFilter !== "All" && t.status !== statusFilter) return false;
      if (
        departmentFilter &&
        departmentFilter !== "All" &&
        t.department.toLowerCase() !== departmentFilter.toLowerCase()
      ) {
        return false;
      }
      if (typeFilter && typeFilter !== "All" && t.taskType !== typeFilter) return false;
      return true;
    });

    return NextResponse.json({
      success: true,
      source: result.source,
      data: {
        tasks: filteredTasks,
        employeeStats: result.employeeStats,
        actor: {
          employeeId: actor.employeeId,
          name: actor.name,
          role: actor.role,
          department: actor.department,
        },
      },
    });
  } catch (err) {
    return handleTaskApiError(err, "load operational tasks");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const actor = await resolveTaskActor(req);

    const parsed = createTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid task payload",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const created = await createOperationalTask(parsed.data, actor);
    return NextResponse.json(
      {
        success: true,
        data: created,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleTaskApiError(err, "create operational task");
  }
}
