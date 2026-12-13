import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { createProjectCrewAllocation, getCrewWorkspace } from "@/lib/crew-db";
import { checkCrewAllocationConflicts } from "@/lib/crew-logic";

const milestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  amount: z.number().min(0),
});

const createAllocationSchema = z.object({
  action: z.enum(["create", "check_conflict"]).optional(),
  staffId: z.string().min(1, "Staff member is required"),
  projectId: z.string().trim().min(1, "Project is required").max(80),
  projectName: z.string().trim().min(1).max(255),
  projectStatus: z.string().trim().max(40).optional(),
  responsibility: z.string().trim().min(2, "Project-specific responsibility is required").max(220),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be YYYY-MM-DD"),
  paymentModel: z.enum(["Fixed Project Fee", "Daily Rate", "Hourly Rate", "Milestone-based"]),
  currency: z.enum(["AFN", "USD"]).default("AFN"),
  units: z.number().positive().default(1),
  agreedRate: z.number().min(0),
  milestones: z.array(milestoneSchema).max(20).optional(),
  allocationStatus: z.enum(["Assigned", "In Progress", "Completed", "Cancelled"]).optional(),
  notes: z.string().trim().max(1500).optional(),
  excludeAllocationId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const workspace = await getCrewWorkspace();
    const projectId = req.nextUrl.searchParams.get("projectId");
    const staffId = req.nextUrl.searchParams.get("staffId");
    const allocations = workspace.data.allocations.filter((a) => {
      if (projectId && a.projectId !== projectId) return false;
      if (staffId && a.staffId !== staffId) return false;
      return true;
    });
    return NextResponse.json({
      success: true,
      source: workspace.source,
      data: allocations,
    });
  } catch (err) {
    return handleCrewApiError(err, "load crew allocations");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    const body = await req.json();

    if (body?.action === "check_conflict") {
      const checkSchema = z.object({
        staffId: z.string().min(1),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        excludeAllocationId: z.string().optional(),
      });
      const parsedCheck = checkSchema.safeParse(body);
      if (!parsedCheck.success) {
        return NextResponse.json(
          { success: false, code: "VALIDATION_ERROR", error: "Invalid date range for conflict check." },
          { status: 400 },
        );
      }
      const workspace = await getCrewWorkspace();
      const staffMember = workspace.data.staff.find((s) => s.id === parsedCheck.data.staffId);
      const result = checkCrewAllocationConflicts({
        staff: staffMember,
        allocations: workspace.data.allocations,
        staffId: parsedCheck.data.staffId,
        startDate: parsedCheck.data.startDate,
        endDate: parsedCheck.data.endDate,
        excludeAllocationId: parsedCheck.data.excludeAllocationId,
      });
      return NextResponse.json({ success: true, data: result });
    }

    requireRole(actor, ["ceo", "hoo", "production", "admin"], "allocate project crew");
    const parsed = createAllocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid crew allocation payload",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const created = await createProjectCrewAllocation(parsed.data, actor);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    return handleCrewApiError(err, "create project crew allocation");
  }
}
