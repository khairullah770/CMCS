import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, resolveCrewActor } from "@/lib/crew-auth";
import { listEmployeeDirectory, registerDirectoryEmployee } from "@/lib/employees-directory";
import { handleTaskApiError } from "@/lib/task-auth";

const registerEmployeeSchema = z.object({
  employeeId: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(200),
  firstName: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email("Valid employee email is required"),
  role: z.string().trim().min(2).max(120),
  designation: z.string().trim().min(2).max(160).optional(),
  department: z.string().trim().min(2).max(120),
  employmentType: z.string().trim().max(60).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const department = req.nextUrl.searchParams.get("department")?.trim() || undefined;
    const includeExecParam = req.nextUrl.searchParams.get("includeExecutive");
    const includeExecutive = includeExecParam === "false" ? false : true;

    const directory = await listEmployeeDirectory({
      department: department && department !== "All" ? department : undefined,
      includeExecutive,
    });

    return NextResponse.json({
      success: true,
      source: directory.source,
      data: {
        employees: directory.employees,
        departments: directory.departments,
      },
    });
  } catch (err) {
    return handleTaskApiError(err, "load employee directory");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveCrewActor(req);
    requireRole(
      actor,
      ["ceo", "hoo", "admin", "hr", "administrationEmployee"],
      "register employees in the directory",
    );

    const body = await req.json();
    const parsed = registerEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: parsed.error.issues[0]?.message || "Invalid employee payload",
          details: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const firstName =
      parsed.data.firstName?.trim() ||
      parsed.data.name.trim().split(/\s+/)[0] ||
      parsed.data.name.trim();

    const record = registerDirectoryEmployee({
      employeeId: parsed.data.employeeId,
      name: parsed.data.name,
      firstName,
      email: parsed.data.email,
      role: parsed.data.role,
      designation: parsed.data.designation || parsed.data.role,
      department: parsed.data.department,
      employmentType: parsed.data.employmentType,
    });

    return NextResponse.json({ success: true, data: record }, { status: 201 });
  } catch (err) {
    return handleTaskApiError(err, "register employee in directory");
  }
}
