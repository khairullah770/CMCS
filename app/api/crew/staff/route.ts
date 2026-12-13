import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { getCrewWorkspace, upsertCrewStaff } from "@/lib/crew-db";
import { calculateStaffFinancialSummary } from "@/lib/crew-logic";

const portfolioDocSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  docType: z.enum([
    "Portfolio Link",
    "CV / Resume",
    "ID / Passport",
    "Contract",
    "Certificate",
    "Other",
  ]),
  url: z.string().trim().min(1),
  fileName: z.string().optional(),
  uploadedAt: z.string().min(4),
});

const createStaffSchema = z.object({
  prefix: z.string().trim().max(20).optional(),
  fullName: z.string().trim().min(2, "Full name is required").max(180),
  photoUrl: z.string().optional(),
  staffType: z.enum(["Freelancer", "External Crew"]),
  designation: z.string().trim().min(2, "Professional designation is required").max(160),
  mobile: z.string().trim().max(60).optional(),
  telephone: z.string().trim().max(60).optional(),
  email: z.string().trim().max(200).optional(),
  city: z.string().trim().max(120).optional(),
  country: z.string().trim().max(120).optional(),
  address: z.string().trim().max(500).optional(),
  experience: z.string().trim().max(2000).optional(),
  professionalBio: z.string().trim().max(2000).optional(),
  skills: z.array(z.string().trim().max(80)).max(30).optional(),
  supplierName: z.string().trim().max(180).optional(),
  companyName: z.string().trim().max(180).optional(),
  managedBy: z.string().trim().max(150).optional(),
  portfolioDocuments: z.array(portfolioDocSchema).max(30).optional(),
  availabilityStatus: z.enum(["Available", "Unavailable"]).default("Available"),
  recordStatus: z.enum(["Active", "Inactive"]).default("Active"),
});

export async function GET(req: NextRequest) {
  try {
    const workspace = await getCrewWorkspace();
    const summaries = workspace.data.staff.map((member) => ({
      ...member,
      financialSummary: calculateStaffFinancialSummary(
        member.id,
        workspace.data.allocations,
        workspace.data.payments,
      ),
    }));
    const staffTypeFilter = req.nextUrl.searchParams.get("staffType");
    const availabilityFilter = req.nextUrl.searchParams.get("availability");
    const statusFilter = req.nextUrl.searchParams.get("status");
    const filtered = summaries.filter((item) => {
      if (staffTypeFilter && staffTypeFilter !== "All" && item.staffType !== staffTypeFilter) {
        return false;
      }
      if (
        availabilityFilter &&
        availabilityFilter !== "All" &&
        item.availabilityStatus !== availabilityFilter
      ) {
        return false;
      }
      if (statusFilter && statusFilter !== "All" && item.recordStatus !== statusFilter) {
        return false;
      }
      return true;
    });

    return NextResponse.json({
      success: true,
      source: workspace.source,
      data: {
        staff: filtered,
        allocations: workspace.data.allocations,
        payments: workspace.data.payments,
        auditLogs: workspace.data.auditLogs,
      },
    });
  } catch (err) {
    return handleCrewApiError(err, "load staff directory");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(actor, ["ceo", "hoo", "admin", "hr"], "create staff profiles");

    const body = await req.json();
    const parsed = createStaffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid staff profile input",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const created = await upsertCrewStaff(parsed.data, actor);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    return handleCrewApiError(err, "create staff profile");
  }
}
