import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { updateProjectCrewAllocation } from "@/lib/crew-db";

const milestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  amount: z.number().min(0),
});

const patchAllocationSchema = z.object({
  responsibility: z.string().trim().min(2).max(220).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentModel: z
    .enum(["Fixed Project Fee", "Daily Rate", "Hourly Rate", "Milestone-based"])
    .optional(),
  currency: z.enum(["AFN", "USD"]).optional(),
  units: z.number().positive().optional(),
  agreedRate: z.number().min(0).optional(),
  milestones: z.array(milestoneSchema).max(20).optional(),
  allocationStatus: z
    .enum(["Assigned", "In Progress", "Completed", "Cancelled"])
    .optional(),
  projectStatus: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(actor, ["ceo", "hoo", "production", "admin"], "update crew allocation");
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchAllocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid allocation update payload",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const updated = await updateProjectCrewAllocation(id, parsed.data, actor);
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleCrewApiError(err, "update project crew allocation");
  }
}
