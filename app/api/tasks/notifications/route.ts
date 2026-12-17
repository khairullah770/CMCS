import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleTaskApiError, resolveTaskActor } from "@/lib/task-auth";
import {
  listTaskNotificationsForActor,
  markTaskNotificationsReadForActor,
} from "@/lib/tasks-db";

const markReadSchema = z.object({
  notificationId: z.string().trim().min(1).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const actor = await resolveTaskActor(req);
    const notifications = await listTaskNotificationsForActor(actor);
    const unreadCount = notifications.filter((n) => !n.read).length;

    return NextResponse.json({
      success: true,
      data: {
        notifications,
        unreadCount,
      },
    });
  } catch (err) {
    return handleTaskApiError(err, "load task notifications");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = await resolveTaskActor(req);
    const body = await req.json().catch(() => ({}));
    const parsed = markReadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid notification payload",
        },
        { status: 400 },
      );
    }

    await markTaskNotificationsReadForActor(actor, parsed.data.notificationId);
    const notifications = await listTaskNotificationsForActor(actor);
    const unreadCount = notifications.filter((n) => !n.read).length;

    return NextResponse.json({
      success: true,
      data: {
        notifications,
        unreadCount,
      },
    });
  } catch (err) {
    return handleTaskApiError(err, "mark task notifications read");
  }
}
