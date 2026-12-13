import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { deleteCrewStaff, upsertCrewStaff } from "@/lib/crew-db";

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

const updateStaffSchema = z.object({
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
  availabilityStatus: z.enum(["Available", "Unavailable"]),
  recordStatus: z.enum(["Active", "Inactive"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(actor, ["ceo", "hoo", "admin", "hr"], "update staff profiles");
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateStaffSchema.safeParse(body);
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

    const updated = await upsertCrewStaff({ ...parsed.data, id }, actor);
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleCrewApiError(err, "update staff profile");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(actor, ["ceo", "hoo", "admin"], "delete staff profiles");
    const { id } = await context.params;
    await deleteCrewStaff(id, actor);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleCrewApiError(err, "delete staff profile");
  }
}
