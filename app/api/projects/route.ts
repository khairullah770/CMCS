import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import {
  buildLiveResourceCatalog,
  checkAvailabilityForDraft,
  listClients,
  listProjectsWorkspace,
  ProjectDomainError,
  upsertProjectWithAllocations,
} from "@/lib/projects-db";

const allocationSchema = z.object({
  id: z.string().optional(),
  resourceType: z.enum(["Staff", "Equipment", "Services"]),
  resourceSource: z.enum([
    "InternalEmployee",
    "CrewStaff",
    "InternalEquipment",
    "EquipmentKit",
    "SupplierCatalog",
    "ChinarService",
  ]),
  resourceId: z.string().min(1),
  resourceLabel: z.string().min(1),
  supplierId: z.string().optional(),
  supplierName: z.string().optional(),
  assignedFunction: z.string().default("Production"),
  quantity: z.number().positive(),
  unitType: z.enum([
    "Per Hour",
    "Per Day",
    "Per Project",
    "Per Minute",
    "Per Package",
    "Custom",
  ]),
  startDateTime: z.string().min(8),
  endDateTime: z.string().min(8),
  originalCurrency: z.enum(["USD", "AFN"]),
  costRate: z.number().min(0),
  sellingRate: z.number().min(0),
  exchangeRate: z.number().positive().optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  taxPercent: z.number().min(0).optional(),
  notes: z.string().max(1500).optional(),
  linkedCrewAllocationId: z.string().optional(),
  linkedEquipmentBookingId: z.string().optional(),
  linkedServiceAllocationId: z.string().optional(),
});

const flexibleCostItemSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1, "Expense item name is required").max(200),
  cost: z.number().finite().min(0, "Expense cost must be 0 or greater"),
});

const upsertSchema = z.object({
  action: z.enum(["save_draft", "submit", "update", "check_availability"]),
  id: z.string().optional(),
  name: z.string().trim().min(1, "Project title is required").max(255).optional(),
  clientId: z.string().optional(),
  client: z.string().trim().min(1).max(255).optional(),
  clientContactPerson: z.string().max(255).optional(),
  clientPhone: z.string().max(100).optional(),
  clientEmail: z.string().max(255).optional(),
  clientAddress: z.string().max(500).optional(),
  owner: z.string().trim().min(1).max(255).optional(),
  department: z.string().max(100).optional(),
  category: z.string().max(120).optional(),
  description: z.string().max(2000).optional(),
  tvProgram: z.string().max(255).optional(),
  version: z.string().max(40).optional(),
  validity: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD").optional(),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be YYYY-MM-DD").optional(),
  status: z.enum(["Upcoming", "In Progress", "Completed", "Rejected"]).optional(),
  currency: z.enum(["USD", "AFN"]).default("USD"),
  exchangeRate: z.number().positive().default(70),
  discountPercent: z.number().min(0).max(100).default(0),
  additionalFees: z.number().min(0).default(0),
  taxPercent: z.number().min(0).default(0),
  additionalCopyrightsCost: z.number().min(0).optional(),
  additionalCopyrightsSelling: z.number().min(0).optional(),
  additionalSuppliesCost: z.number().min(0).optional(),
  additionalSuppliesSelling: z.number().min(0).optional(),
  paymentTerms: z.string().max(120).optional(),
  internalNotes: z.string().max(2000).optional(),
  financialNotes: z.string().max(2000).optional(),
  specialInstructions: z.string().max(2000).optional(),
  restDays: z.number().int().min(0).default(0),
  internalEquipmentRestPercent: z.number().min(0).max(100).default(0),
  externalEquipmentRestPercent: z.number().min(0).max(100).default(0),
  internalEmployeesRestPercent: z.number().min(0).max(100).default(0),
  externalStaffRestPercent: z.number().min(0).max(100).default(0),
  logisticsCosts: z.array(flexibleCostItemSchema).max(500).default([]),
  additionalCosts: z.array(flexibleCostItemSchema).max(500).default([]),
  quotationId: z.string().optional(),
  allocations: z.array(allocationSchema).default([]),
});

function handleProjectError(err: unknown, context: string) {
  if (err instanceof ProjectDomainError) {
    return NextResponse.json(
      { success: false, code: err.code, error: err.message, details: err.details },
      { status: err.status },
    );
  }
  return handleCrewApiError(err, context);
}

export async function GET() {
  try {
    const [workspace, resourceCatalog, clients] = await Promise.all([
      listProjectsWorkspace(),
      buildLiveResourceCatalog(),
      listClients(),
    ]);
    return NextResponse.json({
      success: true,
      source: workspace.source,
      data: {
        ...workspace.data,
        resourceCatalog,
        clients: clients.data,
      },
    });
  } catch (err) {
    return handleProjectError(err, "load projects workspace");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    const body = await req.json();
    const parsed = upsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid project payload",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const d = parsed.data;
    if (d.action === "check_availability") {
      const check = await checkAvailabilityForDraft({
        projectId: d.id || "DRAFT-CHECK",
        allocations: d.allocations,
        currency: d.currency,
        exchangeRate: d.exchangeRate,
      });
      return NextResponse.json({ success: true, data: check });
    }

    requireRole(actor, ["hoo", "production", "admin", "ceo"], "create or update projects");

    if (!d.name || !d.client || !d.owner || !d.start || !d.end) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: "Project title, client, production manager, start date, and end date are required.",
        },
        { status: 400 },
      );
    }
    if (d.end < d.start) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: "Project end date cannot be earlier than start date.",
        },
        { status: 400 },
      );
    }

    const bundle = await upsertProjectWithAllocations(
      {
        id: d.id,
        name: d.name,
        clientId: d.clientId,
        client: d.client,
        clientContactPerson: d.clientContactPerson,
        clientPhone: d.clientPhone,
        clientEmail: d.clientEmail,
        clientAddress: d.clientAddress,
        owner: d.owner,
        department: d.department,
        category: d.category,
        description: d.description,
        tvProgram: d.tvProgram,
        version: d.version,
        validity: d.validity,
        country: d.country,
        city: d.city,
        start: d.start,
        end: d.end,
        status: d.status,
        currency: d.currency,
        exchangeRate: d.exchangeRate,
        discountPercent: d.discountPercent,
        additionalFees: d.additionalFees,
        taxPercent: d.taxPercent,
        additionalCopyrightsCost: d.additionalCopyrightsCost,
        additionalCopyrightsSelling: d.additionalCopyrightsSelling,
        additionalSuppliesCost: d.additionalSuppliesCost,
        additionalSuppliesSelling: d.additionalSuppliesSelling,
        paymentTerms: d.paymentTerms,
        internalNotes: d.internalNotes,
        financialNotes: d.financialNotes,
        specialInstructions: d.specialInstructions,
        restDays: d.restDays,
        internalEquipmentRestPercent: d.internalEquipmentRestPercent,
        externalEquipmentRestPercent: d.externalEquipmentRestPercent,
        internalEmployeesRestPercent: d.internalEmployeesRestPercent,
        externalStaffRestPercent: d.externalStaffRestPercent,
        logisticsCosts: d.logisticsCosts.map((item, idx) => ({
          id: item.id || `fc-${idx + 1}`,
          name: item.name,
          cost: item.cost,
        })),
        additionalCosts: d.additionalCosts.map((item, idx) => ({
          id: item.id || `fc-${idx + 1}`,
          name: item.name,
          cost: item.cost,
        })),
        quotationId: d.quotationId,
        mode: d.action,
        allocations: d.allocations,
      },
      actor,
    );

    return NextResponse.json(
      { success: true, data: bundle },
      { status: d.id ? 200 : 201 },
    );
  } catch (err) {
    return handleProjectError(err, "save or submit project");
  }
}
