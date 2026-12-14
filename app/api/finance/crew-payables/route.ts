import { NextRequest, NextResponse } from "next/server";
import { handleCrewApiError } from "@/lib/crew-auth";
import { getCrewWorkspace } from "@/lib/crew-db";
import { getFinancePayablesWorkspace } from "@/lib/finance-payables-db";

export async function GET(req: NextRequest) {
  try {
    const [payablesWs, crewWs] = await Promise.all([
      getFinancePayablesWorkspace(),
      getCrewWorkspace(),
    ]);

    const staffId = req.nextUrl.searchParams.get("staffId");
    const projectId = req.nextUrl.searchParams.get("projectId");
    const currency = req.nextUrl.searchParams.get("currency");

    const commitments = payablesWs.data.crewCommitments.filter((c) => {
      if (staffId && c.staffId !== staffId) return false;
      if (projectId && c.projectId !== projectId) return false;
      if (currency && c.currency !== currency) return false;
      return true;
    });

    const payments = crewWs.data.payments.filter((p) => {
      if (staffId && p.staffId !== staffId) return false;
      if (projectId && p.projectId !== projectId) return false;
      if (currency && p.currency !== currency) return false;
      return true;
    });

    const history = staffId
      ? payablesWs.crewFinancialHistory.filter((h) => h.staffId === staffId)
      : payablesWs.crewFinancialHistory;

    return NextResponse.json({
      success: true,
      source: payablesWs.source,
      data: {
        commitments,
        payments,
        staff: crewWs.data.staff,
        allocations: crewWs.data.allocations,
        auditLogs: payablesWs.data.auditLogs.filter((a) => a.ledger === "CrewPayables"),
      },
      crewFinancialHistory: history,
    });
  } catch (err) {
    return handleCrewApiError(err, "load freelancer & crew payables");
  }
}
