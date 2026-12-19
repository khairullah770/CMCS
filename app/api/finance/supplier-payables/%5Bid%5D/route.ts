import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import {
  FinancePayablesError,
  getFinancePayablesWorkspace,
  processSupplierPayableAction,
} from "@/lib/finance-payables-db";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify_invoice"),
    invoiceId: z.string().min(1),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("approve_invoice"),
    invoiceId: z.string().min(1),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("reject_invoice"),
    invoiceId: z.string().min(1),
    reason: z.string().trim().min(3, "Rejection reason is required").max(1000),
  }),
  z.object({
    action: z.literal("record_payment"),
    invoiceId: z.string().optional(),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    amount: z.number().positive("Payment amount must be greater than zero"),
    paymentMethod: z.string().trim().min(2).max(60),
    referenceNumber: z.string().trim().max(120).optional(),
    receiptName: z.string().trim().max(255).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("hold_deposit"),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    amount: z.number().positive("Deposit amount must be greater than zero"),
    paymentMethod: z.string().trim().min(2).max(60),
    referenceNumber: z.string().trim().max(120).optional(),
    receiptName: z.string().trim().max(255).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("refund_deposit"),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    amount: z.number().positive("Refund amount must be greater than zero"),
    paymentMethod: z.string().trim().min(2).max(60),
    referenceNumber: z.string().trim().max(120).optional(),
    receiptName: z.string().trim().max(255).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("apply_deposit"),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    amount: z.number().positive("Deposit amount must be greater than zero"),
    notes: z.string().trim().max(1000).optional(),
  }),
]);

function handlePayablesError(err: unknown, contextLabel: string) {
  if (err instanceof FinancePayablesError) {
    return NextResponse.json(
      { success: false, code: err.code, error: err.message, details: err.details },
      { status: err.status },
    );
  }
  return handleCrewApiError(err, contextLabel);
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const ws = await getFinancePayablesWorkspace();
    const commitment = ws.data.supplierCommitments.find((c) => c.id === id);
    if (!commitment) {
      return NextResponse.json(
        { success: false, code: "NOT_FOUND", error: "Supplier payable commitment not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({
      success: true,
      data: {
        commitment,
        invoices: ws.data.supplierInvoices.filter((i) => i.commitmentId === id),
        transactions: ws.data.supplierTransactions.filter((t) => t.commitmentId === id),
      },
    });
  } catch (err) {
    return handlePayablesError(err, "load supplier payable commitment");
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
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid supplier payable action",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const action = parsed.data.action;
    if (action === "verify_invoice" || action === "reject_invoice") {
      requireRole(actor, ["finance", "hoo", "ceo", "admin"], "verify or reject supplier invoices");
    } else if (action === "approve_invoice") {
      requireRole(actor, ["ceo", "hoo", "admin"], "approve supplier invoices");
    } else {
      requireRole(
        actor,
        ["finance", "ceo", "admin"],
        "record supplier payments or security deposits",
      );
    }

    const result = await processSupplierPayableAction(id, parsed.data, actor);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return handlePayablesError(err, "update supplier payable");
  }
}
