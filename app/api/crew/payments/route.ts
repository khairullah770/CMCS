import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { createCrewPaymentRecord, getCrewWorkspace } from "@/lib/crew-db";

const createPaymentSchema = z.object({
  allocationId: z.string().min(1, "Project crew allocation is required"),
  recordType: z.enum(["External Invoice", "Payment Voucher", "Advance"]),
  invoiceNumber: z.string().trim().max(120).optional(),
  documentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Document date must be YYYY-MM-DD"),
  requestedAmount: z.number().positive("Amount must be greater than zero"),
  attachmentName: z.string().trim().max(255).optional(),
  attachmentData: z.string().optional(),
  notes: z.string().trim().max(1500).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const workspace = await getCrewWorkspace();
    const staffId = req.nextUrl.searchParams.get("staffId");
    const projectId = req.nextUrl.searchParams.get("projectId");
    const payments = workspace.data.payments.filter((p) => {
      if (staffId && p.staffId !== staffId) return false;
      if (projectId && p.projectId !== projectId) return false;
      return true;
    });
    return NextResponse.json({
      success: true,
      source: workspace.source,
      data: payments,
    });
  } catch (err) {
    return handleCrewApiError(err, "load freelancer & crew payments");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(
      actor,
      ["ceo", "hoo", "finance", "production", "admin"],
      "submit crew invoices or payment vouchers",
    );

    const body = await req.json();
    const parsed = createPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid payment record input",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const created = await createCrewPaymentRecord(parsed.data, actor);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    return handleCrewApiError(err, "create crew payment record");
  }
}
