import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleCrewApiError, requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { listClients, ProjectDomainError, saveClientRecord } from "@/lib/projects-db";

const clientSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Client name is required").max(255),
  contactPerson: z.string().max(255).default(""),
  phone: z.string().max(100).default(""),
  email: z.string().max(255).default(""),
  address: z.string().max(500).default(""),
  type: z.enum(["Individual", "Company", "Organization"]).default("Company"),
  notes: z.string().max(2000).default(""),
  createdAt: z.string().optional(),
  managedBy: z.string().optional(),
});

export async function GET() {
  try {
    const res = await listClients();
    return NextResponse.json({ success: true, source: res.source, data: res.data });
  } catch (err) {
    return handleCrewApiError(err, "load clients");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(actor, ["ceo", "hoo", "admin"], "create or update clients");
    const body = await req.json();
    const parsed = clientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid client payload",
        },
        { status: 400 },
      );
    }

    const saved = await saveClientRecord({
      ...parsed.data,
      id: parsed.data.id ?? "",
      createdAt: parsed.data.createdAt ?? new Date().toISOString().slice(0, 10),
    });
    return NextResponse.json({ success: true, data: saved }, { status: 201 });
  } catch (err) {
    if (err instanceof ProjectDomainError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.status },
      );
    }
    return handleCrewApiError(err, "save client");
  }
}
