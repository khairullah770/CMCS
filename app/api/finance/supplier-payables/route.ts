import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import {
  FinancePayablesError,
  getFinancePayablesWorkspace,
  recordSupplierInvoice,
} from "@/lib/finance-payables-db";

const createInvoiceSchema = z.object({
  commitmentId: z.string().min(1, "Supplier commitment is required"),
  invoiceNumber: z.string().trim().min(1, "Invoice number is required").max(120),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invoice date must be YYYY-MM-DD"),
  dueDate: z.string().max(20).optional(),
  amount: z.number().positive("Invoice amount must be greater than zero"),
  additionalCharges: z.number().min(0).optional(),
  attachmentName: z.string().trim().max(255).optional(),
  attachmentData: z.string().optional(),
  notes: z.string().trim().max(1500).optional(),
});

function handlePayablesError(err: unknown, contextLabel: string) {
  if (err instanceof FinancePayablesError) {
    return NextResponse.json(
      { success: false, code: err.code, error: err.message, details: err.details },
      { status: err.status },
    );
  }
  return handleCrewApiError(err, contextLabel);
}

export async function GET(req: NextRequest) {
  try {
    const ws = await getFinancePayablesWorkspace();
    const supplierId = req.nextUrl.searchParams.get("supplierId");
    const projectId = req.nextUrl.searchParams.get("projectId");
    const currency = req.nextUrl.searchParams.get("currency");

    const commitments = ws.data.supplierCommitments.filter((c) => {
      if (supplierId && c.supplierId !== supplierId) return false;
      if (projectId && c.projectId !== projectId) return false;
      if (currency && c.currency !== currency) return false;
      return true;
    });

    const commitmentIds = new Set(commitments.map((c) => c.id));
    const invoices = ws.data.supplierInvoices.filter((i) => commitmentIds.has(i.commitmentId));
    const transactions = ws.data.supplierTransactions.filter((t) =>
      commitmentIds.has(t.commitmentId),
    );

    return NextResponse.json({
      success: true,
      source: ws.source,
      data: {
        commitments,
        invoices,
        transactions,
        auditLogs: ws.data.auditLogs.filter((a) => a.ledger === "SupplierPayables"),
      },
      supplierSummaries: ws.supplierSummaries,
    });
  } catch (err) {
    return handlePayablesError(err, "load external supplier payables");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(
      actor,
      ["finance", "ceo", "hoo", "admin"],
      "record supplier invoices",
    );

    const body = await req.json();
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid supplier invoice input",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const invoice = await recordSupplierInvoice(parsed.data, actor);
    return NextResponse.json({ success: true, data: invoice }, { status: 201 });
  } catch (err) {
    return handlePayablesError(err, "record supplier invoice");
  }
}
