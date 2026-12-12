import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyToken } from "@/lib/auth";
import {
  getEquipmentWorkspace,
  recordAuditEntryPg,
  syncWorkspaceMutationPg,
} from "@/lib/equipment-db";
import {
  calculateRentalFinancials,
  checkInternalBookingAvailability,
  deriveNextSequentialCode,
} from "@/lib/equipment-logic";

const roleSchema = z.enum([
  "ceo",
  "hoo",
  "finance",
  "technical",
  "production",
  "admin",
  "administrationEmployee",
  "hr",
  "employee",
]);

async function resolveActor(req: NextRequest, bodyActor?: { name?: string; role?: string }) {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && token !== "cmcs-demo-access-token") {
      try {
        const payload = await verifyToken(token);
        return {
          name: bodyActor?.name || payload.email,
          role: payload.roleName?.toLowerCase() || "hoo",
        };
      } catch {
        // Fallback to header/body check below if demo session
      }
    }
  }
  const role = req.headers.get("x-cmcs-role") || bodyActor?.role || "hoo";
  const parsedRole = roleSchema.safeParse(role);
  return {
    name: req.headers.get("x-cmcs-actor") || bodyActor?.name || "Wali Khan",
    role: parsedRole.success ? parsedRole.data : "hoo",
  };
}

const syncSchema = z.object({
  action: z.enum(["sync_state", "validate_booking", "calculate_rental"]),
  state: z.any().optional(),
  bookingCheck: z
    .object({
      allocationType: z.enum(["Internal", "Kit", "External"]),
      internalEquipmentId: z.string().optional(),
      kitId: z.string().optional(),
      requestedQuantity: z.number().int().min(1),
      usageStartDate: z.string().min(8),
      usageEndDate: z.string().min(8),
      excludeBookingId: z.string().optional(),
    })
    .optional(),
  rentalCalc: z
    .object({
      quantity: z.number().int().min(1),
      dailyRate: z.number().min(0),
      receivingDate: z.string().min(8),
      expectedReturnDate: z.string().min(8),
      actualReturnDate: z.string().optional(),
      additionalCharges: z.number().min(0).optional(),
      initialAmountPaid: z.number().min(0).optional(),
    })
    .optional(),
  audit: z
    .object({
      entityType: z.enum([
        "InternalEquipment",
        "Category",
        "Kit",
        "Supplier",
        "ExternalRental",
        "RentalPayment",
        "Booking",
        "Maintenance",
      ]),
      entityId: z.string(),
      entityLabel: z.string(),
      action: z.string(),
      summary: z.string(),
    })
    .optional(),
});

export async function GET() {
  try {
    const workspace = await getEquipmentWorkspace();
    return NextResponse.json({
      success: true,
      source: workspace.source,
      data: workspace.data,
    });
  } catch (error) {
    console.error("GET /api/equipment failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load equipment workspace" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveActor(req);
    const json = await req.json();
    const parsed = syncSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid equipment payload", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { action, state, bookingCheck, rentalCalc, audit } = parsed.data;
    const current = await getEquipmentWorkspace();

    if (action === "validate_booking" && bookingCheck) {
      const sourceState = state ?? current.data;
      const result = checkInternalBookingAvailability({
        ...bookingCheck,
        internalEquipment: sourceState.internalEquipment ?? [],
        kits: sourceState.kits ?? [],
        bookings: sourceState.bookings ?? [],
      });
      return NextResponse.json({ success: true, data: result });
    }

    if (action === "calculate_rental" && rentalCalc) {
      const result = calculateRentalFinancials(rentalCalc);
      return NextResponse.json({ success: true, data: result });
    }

    // RBAC guard for mutations
    const allowedMutationRoles = new Set(["hoo", "finance", "ceo", "admin"]);
    if (!allowedMutationRoles.has(actor.role)) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions for equipment changes" },
        { status: 403 },
      );
    }

    if (action === "sync_state" && state) {
      await syncWorkspaceMutationPg(state);
      if (audit) {
        await recordAuditEntryPg({
          ...audit,
          actorName: actor.name,
          actorRole: actor.role,
        });
      }
      return NextResponse.json({
        success: true,
        nextCodeSample: deriveNextSequentialCode("EQP-", (state.internalEquipment || []).map((i: any) => i.code)),
        updatedAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({ success: false, error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/equipment failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to process equipment operation" },
      { status: 500 },
    );
  }
}
