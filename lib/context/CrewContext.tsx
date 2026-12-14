"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  AllocationConflict,
  CrewAllocationStatus,
  CrewAuditEntry,
  CrewAvailability,
  CrewCurrency,
  CrewMilestoneItem,
  CrewPaymentModel,
  CrewPaymentRecord,
  CrewPaymentRecordType,
  CrewPortfolioDocument,
  CrewRecordStatus,
  CrewStaffMember,
  CrewStaffType,
  CrewWorkspacePayload,
  ProjectCrewAllocation,
  StaffFinancialSummary,
} from "../crew-types";
import {
  CrewMemberFinancialHistorySummary,
  CrewPayableCommitment,
  FinancePayablesAuditEntry,
} from "../finance-payables-types";
import { buildInitialCrewWorkspaceState } from "../crew-seed";
import { calculateStaffFinancialSummary } from "../crew-logic";
import { Role } from "../types";
import { safeParseJson } from "../safe-json";

export type CrewActionResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: string; code?: string; conflicts?: AllocationConflict[] };

export interface SaveCrewStaffPayload {
  id?: string;
  prefix?: string;
  fullName: string;
  photoUrl?: string;
  staffType: CrewStaffType;
  designation: string;
  mobile?: string;
  telephone?: string;
  email?: string;
  city?: string;
  country?: string;
  address?: string;
  experience?: string;
  professionalBio?: string;
  skills?: string[];
  supplierName?: string;
  companyName?: string;
  managedBy?: string;
  portfolioDocuments?: CrewPortfolioDocument[];
  availabilityStatus: CrewAvailability;
  recordStatus: CrewRecordStatus;
}

export interface CreateAllocationPayload {
  staffId: string;
  projectId: string;
  projectName: string;
  projectStatus?: string;
  responsibility: string;
  startDate: string;
  endDate: string;
  paymentModel: CrewPaymentModel;
  currency: CrewCurrency;
  units: number;
  agreedRate: number;
  milestones?: CrewMilestoneItem[];
  allocationStatus?: CrewAllocationStatus;
  notes?: string;
}

export interface UpdateAllocationPayload {
  responsibility?: string;
  startDate?: string;
  endDate?: string;
  paymentModel?: CrewPaymentModel;
  currency?: CrewCurrency;
  units?: number;
  agreedRate?: number;
  milestones?: CrewMilestoneItem[];
  allocationStatus?: CrewAllocationStatus;
  projectStatus?: string;
  notes?: string;
}

export interface SubmitCrewPaymentPayload {
  allocationId: string;
  recordType: CrewPaymentRecordType;
  invoiceNumber?: string;
  documentDate: string;
  requestedAmount: number;
  attachmentName?: string;
  attachmentData?: string;
  notes?: string;
}

export type ProcessCrewPaymentPayload =
  | { action: "verify"; notes?: string }
  | { action: "reject_verification"; reason: string }
  | { action: "approve"; approvedAmount?: number; notes?: string }
  | { action: "reject_approval"; reason: string }
  | {
      action: "record_payment";
      paymentDate: string;
      amount: number;
      paymentMethod: string;
      referenceNumber?: string;
      receiptName?: string;
      receiptData?: string;
      notes?: string;
    };

export interface CrewContextValue {
  staff: CrewStaffMember[];
  allocations: ProjectCrewAllocation[];
  payments: CrewPaymentRecord[];
  auditLogs: CrewAuditEntry[];
  crewCommitments: CrewPayableCommitment[];
  crewFinancialHistory: CrewMemberFinancialHistorySummary[];
  crewPayableAuditLogs: FinancePayablesAuditEntry[];
  isLoading: boolean;
  dataSource: "postgres" | "workspace-store";
  role: Role;
  actorName: string;
  canManageStaff: boolean;
  canAllocateCrew: boolean;
  canSubmitCrewPayments: boolean;
  canVerifyCrewPayments: boolean;
  canApproveCrewPayments: boolean;
  canRecordSettlements: boolean;
  refreshWorkspace: () => Promise<void>;
  saveStaff: (payload: SaveCrewStaffPayload) => Promise<CrewActionResult<CrewStaffMember>>;
  deleteStaff: (staffId: string) => Promise<CrewActionResult>;
  checkAllocationConflict: (input: {
    staffId: string;
    startDate: string;
    endDate: string;
    excludeAllocationId?: string;
  }) => Promise<{
    eligible: boolean;
    blockingReason: string | null;
    conflicts: AllocationConflict[];
  }>;
  createAllocation: (
    payload: CreateAllocationPayload,
  ) => Promise<CrewActionResult<ProjectCrewAllocation>>;
  updateAllocation: (
    allocationId: string,
    payload: UpdateAllocationPayload,
  ) => Promise<CrewActionResult<ProjectCrewAllocation>>;
  submitPaymentRecord: (
    payload: SubmitCrewPaymentPayload,
  ) => Promise<CrewActionResult<CrewPaymentRecord>>;
  processPaymentAction: (
    recordId: string,
    payload: ProcessCrewPaymentPayload,
  ) => Promise<CrewActionResult<CrewPaymentRecord>>;
  getStaffFinancialSummary: (staffId: string) => StaffFinancialSummary;
}

const CrewContext = createContext<CrewContextValue | null>(null);

export function CrewProvider({
  role,
  actorName,
  onNotify,
  children,
}: {
  role: Role;
  actorName: string;
  onNotify?: (message: string) => void;
  children: React.ReactNode;
}) {
  const [workspace, setWorkspace] = useState<CrewWorkspacePayload>(() =>
    buildInitialCrewWorkspaceState(),
  );
  const [crewCommitments, setCrewCommitments] = useState<CrewPayableCommitment[]>([]);
  const [crewFinancialHistory, setCrewFinancialHistory] = useState<
    CrewMemberFinancialHistorySummary[]
  >([]);
  const [crewPayableAuditLogs, setCrewPayableAuditLogs] = useState<
    FinancePayablesAuditEntry[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dataSource, setDataSource] = useState<"postgres" | "workspace-store">("workspace-store");

  const authHeaders = useCallback(() => {
    let token = "";
    try {
      token = window.localStorage.getItem("accessToken") || "";
    } catch {
      token = "";
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-cmcs-role": role,
      "x-cmcs-actor": actorName,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }, [actorName, role]);

  const refreshWorkspace = useCallback(async () => {
    try {
      const headers = authHeaders();
      const [staffRes, payablesRes] = await Promise.all([
        fetch("/api/crew/staff", { headers, cache: "no-store" }),
        fetch("/api/finance/crew-payables", { headers, cache: "no-store" }),
      ]);

      if (staffRes.ok) {
        const json = await safeParseJson<{
          success?: boolean;
          source?: "postgres" | "workspace-store";
          data?: CrewWorkspacePayload;
        }>(staffRes);
        if (json?.success && json.data) {
          setWorkspace({
            staff: json.data.staff ?? [],
            allocations: json.data.allocations ?? [],
            payments: json.data.payments ?? [],
            auditLogs: json.data.auditLogs ?? [],
          });
          if (json.source) setDataSource(json.source);
        }
      }

      if (payablesRes.ok) {
        const pJson = await safeParseJson<{
          success?: boolean;
          data?: {
            commitments?: CrewPayableCommitment[];
            auditLogs?: FinancePayablesAuditEntry[];
          };
          crewFinancialHistory?: CrewMemberFinancialHistorySummary[];
        }>(payablesRes);
        if (pJson?.success && pJson.data) {
          setCrewCommitments(pJson.data.commitments ?? []);
          setCrewPayableAuditLogs(pJson.data.auditLogs ?? []);
          setCrewFinancialHistory(pJson.crewFinancialHistory ?? []);
        }
      }
    } catch {
      // Keep current workspace if network request fails transiently
    } finally {
      setIsLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  const saveStaff = useCallback(
    async (payload: SaveCrewStaffPayload): Promise<CrewActionResult<CrewStaffMember>> => {
      try {
        const endpoint = payload.id ? `/api/crew/staff/${payload.id}` : "/api/crew/staff";
        const method = payload.id ? "PATCH" : "POST";
        const res = await fetch(endpoint, {
          method,
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          code?: string;
          data?: CrewStaffMember;
        }>(res);
        if (!res.ok || !json?.success || !json.data) {
          return {
            ok: false,
            error: json?.error || "Failed to save staff profile.",
            code: json?.code,
          };
        }
        await refreshWorkspace();
        onNotify?.(
          payload.id
            ? `Updated staff profile ${json.data.fullName} (${json.data.staffCode}).`
            : `Registered staff profile ${json.data.fullName} (${json.data.staffCode}).`,
        );
        return { ok: true, data: json.data };
      } catch {
        return { ok: false, error: "Network error while saving staff profile." };
      }
    },
    [authHeaders, onNotify, refreshWorkspace],
  );

  const deleteStaff = useCallback(
    async (staffId: string): Promise<CrewActionResult> => {
      try {
        const res = await fetch(`/api/crew/staff/${staffId}`, {
          method: "DELETE",
          headers: authHeaders(),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          code?: string;
        }>(res);
        if (!res.ok || !json?.success) {
          return {
            ok: false,
            error: json?.error || "Failed to delete staff profile.",
            code: json?.code,
          };
        }
        await refreshWorkspace();
        onNotify?.("Staff profile deleted.");
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error while deleting staff profile." };
      }
    },
    [authHeaders, onNotify, refreshWorkspace],
  );

  const checkAllocationConflict = useCallback(
    async (input: {
      staffId: string;
      startDate: string;
      endDate: string;
      excludeAllocationId?: string;
    }) => {
      try {
        const res = await fetch("/api/crew/allocations", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ action: "check_conflict", ...input }),
        });
        const json = await safeParseJson<{
          success?: boolean;
          data?: {
            eligible?: boolean;
            blockingReason?: string | null;
            conflicts?: AllocationConflict[];
          };
        }>(res);
        if (res.ok && json?.success && json.data) {
          return {
            eligible: Boolean(json.data.eligible),
            blockingReason: json.data.blockingReason ?? null,
            conflicts: (json.data.conflicts ?? []) as AllocationConflict[],
          };
        }
      } catch {
        // Fallback below
      }
      return { eligible: true, blockingReason: null, conflicts: [] };
    },
    [authHeaders],
  );

  const createAllocation = useCallback(
    async (
      payload: CreateAllocationPayload,
    ): Promise<CrewActionResult<ProjectCrewAllocation>> => {
      try {
        const res = await fetch("/api/crew/allocations", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          code?: string;
          details?: { conflicts?: AllocationConflict[] };
          data?: ProjectCrewAllocation;
        }>(res);
        if (!res.ok || !json?.success || !json.data) {
          return {
            ok: false,
            error: json?.error || "Failed to create crew allocation.",
            code: json?.code,
            conflicts: json?.details?.conflicts,
          };
        }
        await refreshWorkspace();
        onNotify?.(
          `Allocated ${json.data.staffName} to ${json.data.projectName} (${json.data.allocationCode}).`,
        );
        return { ok: true, data: json.data };
      } catch {
        return { ok: false, error: "Network error while creating crew allocation." };
      }
    },
    [authHeaders, onNotify, refreshWorkspace],
  );

  const updateAllocation = useCallback(
    async (
      allocationId: string,
      payload: UpdateAllocationPayload,
    ): Promise<CrewActionResult<ProjectCrewAllocation>> => {
      try {
        const res = await fetch(`/api/crew/allocations/${allocationId}`, {
          method: "PATCH",
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          code?: string;
          details?: { conflicts?: AllocationConflict[] };
          data?: ProjectCrewAllocation;
        }>(res);
        if (!res.ok || !json?.success || !json.data) {
          return {
            ok: false,
            error: json?.error || "Failed to update crew allocation.",
            code: json?.code,
            conflicts: json?.details?.conflicts,
          };
        }
        await refreshWorkspace();
        onNotify?.(`Updated crew allocation ${json.data.allocationCode}.`);
        return { ok: true, data: json.data };
      } catch {
        return { ok: false, error: "Network error while updating crew allocation." };
      }
    },
    [authHeaders, onNotify, refreshWorkspace],
  );

  const submitPaymentRecord = useCallback(
    async (
      payload: SubmitCrewPaymentPayload,
    ): Promise<CrewActionResult<CrewPaymentRecord>> => {
      try {
        const res = await fetch("/api/crew/payments", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          code?: string;
          data?: CrewPaymentRecord;
        }>(res);
        if (!res.ok || !json?.success || !json.data) {
          return {
            ok: false,
            error: json?.error || "Failed to submit payment record.",
            code: json?.code,
          };
        }
        await refreshWorkspace();
        onNotify?.(
          `Submitted ${json.data.recordType} ${json.data.recordCode} for ${json.data.staffName}.`,
        );
        return { ok: true, data: json.data };
      } catch {
        return { ok: false, error: "Network error while submitting payment record." };
      }
    },
    [authHeaders, onNotify, refreshWorkspace],
  );

  const processPaymentAction = useCallback(
    async (
      recordId: string,
      payload: ProcessCrewPaymentPayload,
    ): Promise<CrewActionResult<CrewPaymentRecord>> => {
      try {
        const res = await fetch(`/api/crew/payments/${recordId}`, {
          method: "PATCH",
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          code?: string;
          data?: CrewPaymentRecord;
        }>(res);
        if (!res.ok || !json?.success || !json.data) {
          return {
            ok: false,
            error: json?.error || "Failed to process payment action.",
            code: json?.code,
          };
        }
        await refreshWorkspace();
        const labelMap: Record<ProcessCrewPaymentPayload["action"], string> = {
          verify: `Verified ${json.data.recordCode}.`,
          reject_verification: `Rejected verification for ${json.data.recordCode}.`,
          approve: `Approved ${json.data.recordCode} for payment.`,
          reject_approval: `Rejected approval for ${json.data.recordCode}.`,
          record_payment: `Recorded settlement on ${json.data.recordCode} (${json.data.paymentStatus}).`,
        };
        onNotify?.(labelMap[payload.action]);
        return { ok: true, data: json.data };
      } catch {
        return { ok: false, error: "Network error while processing payment action." };
      }
    },
    [authHeaders, onNotify, refreshWorkspace],
  );

  const getStaffFinancialSummary = useCallback(
    (staffId: string) =>
      calculateStaffFinancialSummary(staffId, workspace.allocations, workspace.payments),
    [workspace.allocations, workspace.payments],
  );

  const value = useMemo<CrewContextValue>(
    () => ({
      staff: workspace.staff,
      allocations: workspace.allocations,
      payments: workspace.payments,
      auditLogs: workspace.auditLogs,
      crewCommitments,
      crewFinancialHistory,
      crewPayableAuditLogs,
      isLoading,
      dataSource,
      role,
      actorName,
      canManageStaff: role === "ceo" || role === "hoo" || role === "admin" || role === "hr",
      canAllocateCrew:
        role === "ceo" || role === "hoo" || role === "production" || role === "admin",
      canSubmitCrewPayments:
        role === "ceo" ||
        role === "hoo" ||
        role === "finance" ||
        role === "production" ||
        role === "admin",
      canVerifyCrewPayments:
        role === "finance" || role === "hoo" || role === "ceo" || role === "admin",
      canApproveCrewPayments: role === "ceo" || role === "hoo" || role === "admin",
      canRecordSettlements: role === "finance" || role === "ceo" || role === "admin",
      refreshWorkspace,
      saveStaff,
      deleteStaff,
      checkAllocationConflict,
      createAllocation,
      updateAllocation,
      submitPaymentRecord,
      processPaymentAction,
      getStaffFinancialSummary,
    }),
    [
      actorName,
      checkAllocationConflict,
      createAllocation,
      crewCommitments,
      crewFinancialHistory,
      crewPayableAuditLogs,
      dataSource,
      deleteStaff,
      getStaffFinancialSummary,
      isLoading,
      processPaymentAction,
      refreshWorkspace,
      role,
      saveStaff,
      submitPaymentRecord,
      updateAllocation,
      workspace.allocations,
      workspace.auditLogs,
      workspace.payments,
      workspace.staff,
    ],
  );

  return <CrewContext.Provider value={value}>{children}</CrewContext.Provider>;
}

export function useCrewWorkspace(): CrewContextValue {
  const ctx = useContext(CrewContext);
  if (!ctx) {
    throw new Error("useCrewWorkspace must be used inside CrewProvider");
  }
  return ctx;
}
