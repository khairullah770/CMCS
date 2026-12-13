import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { processCrewPaymentAction } from "@/lib/crew-db";

const paymentActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify"),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("reject_verification"),
    reason: z.string().trim().min(3, "Rejection reason is required").max(1000),
  }),
  z.object({
    action: z.literal("approve"),
    approvedAmount: z.number().positive().optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("reject_approval"),
    reason: z.string().trim().min(3, "Rejection reason is required").max(1000),
  }),
  z.object({
    action: z.literal("record_payment"),
    paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Payment date must be YYYY-MM-DD"),
    amount: z.number().positive("Payment amount must be greater than zero"),
    paymentMethod: z.string().trim().min(2).max(60),
    referenceNumber: z.string().trim().max(120).optional(),
    receiptName: z.string().trim().max(255).optional(),
    receiptData: z.string().optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await resolveCrewActor(req);
    const { id } = await context.params;
    const body = await req.json();
    const parsed = paymentActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid payment workflow action",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const action = parsed.data.action;
    if (action === "verify" || action === "reject_verification") {
      requireRole(actor, ["finance", "hoo", "ceo", "admin"], "verify crew invoices/vouchers");
    } else if (action === "approve" || action === "reject_approval") {
      requireRole(actor, ["ceo", "hoo", "admin"], "approve crew payments");
    } else if (action === "record_payment") {
      requireRole(actor, ["finance", "ceo", "admin"], "record crew payment settlements");
    }

    const updated = await processCrewPaymentAction(id, parsed.data, actor);
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleCrewApiError(err, "process crew payment action");
  }
}
