import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServicesWorkspace, syncServicesWorkspacePg } from "@/lib/services-db";

const syncSchema = z.object({
  action: z.enum(["sync_state"]),
  state: z.any().optional(),
});

export async function GET() {
  try {
    const workspace = await getServicesWorkspace();
    return NextResponse.json({
      success: true,
      source: workspace.source,
      data: workspace.data,
    });
  } catch (error) {
    console.error("GET /api/services failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load services workspace" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = syncSchema.safeParse(json);
    if (!parsed.success || !parsed.data.state) {
      return NextResponse.json(
        { success: false, error: "Invalid services payload" },
        { status: 400 },
      );
    }

    await syncServicesWorkspacePg(parsed.data.state);
    return NextResponse.json({
      success: true,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("POST /api/services failed:", error);
    return NextResponse.json(
      { success: false, error: "Services API operation failed" },
      { status: 500 },
    );
  }
}
