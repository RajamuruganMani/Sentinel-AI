import { describe, expect, it } from "vitest";
import { validateLifecycleReason } from "@/app/incident/page";
import { getImportOutcome } from "@/app/logs/page";

describe("Phase 1.6 defect regressions", () => {
  it("rejects whitespace and enforces lifecycle reason length", () => {
    expect(validateLifecycleReason("   ")).toBe("A reason is required.");
    expect(validateLifecycleReason("x".repeat(1001))).toBe("The reason cannot exceed 1000 characters.");
    expect(validateLifecycleReason("Recovery was confirmed")).toBeNull();
  });

  it("distinguishes successful, partial, duplicate-only and rejected imports", () => {
    expect(getImportOutcome({ batch_id: "1", status: "COMPLETED", accepted: 3, rejected: 0, duplicates: 0 }).label).toBe("Successful import");
    expect(getImportOutcome({ batch_id: "2", status: "COMPLETED", accepted: 2, rejected: 1, duplicates: 0 }).label).toBe("Partial import");
    expect(getImportOutcome({ batch_id: "3", status: "COMPLETED", accepted: 0, rejected: 0, duplicates: 2 }).label).toBe("Duplicate-only import");
    expect(getImportOutcome({ batch_id: "4", status: "COMPLETED", accepted: 0, rejected: 3, duplicates: 0 }).label).toBe("Processing completed: all rows were rejected");
  });
});
