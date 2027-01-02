import { beforeEach, describe, expect, it } from "vitest";
import { demoApi, resetDemoState, setDemoRole, loadDemoState } from "../src/lib/demo";

function importForm(name: string, service = "svc-order", source = "upload"): FormData {
  const form = new FormData();
  form.set("file", new File(["bundled fixture"], name, { type: "text/plain" }));
  form.set("service_id", service);
  form.set("source", source);
  form.set("source_timezone", "UTC");
  return form;
}

describe("public demo adapter", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetDemoState();
  });

  it("provides a consistent synthetic seed", async () => {
    const state = loadDemoState();
    expect(state.services).toHaveLength(5);
    expect(state.incidents).toHaveLength(10);
    expect(state.logs).toHaveLength(70);
    expect((await demoApi.services()).every((service) => service.id.startsWith("svc-"))).toBe(true);
  });

  it("enforces role restrictions and restores Viewer read access", async () => {
    setDemoRole("VIEWER");
    await expect(demoApi.createService({ name: "Forbidden", slug: "forbidden", environment: "sandbox", enabled: true })).rejects.toMatchObject({ status: 403 });
    setDemoRole("ADMIN");
    const service = await demoApi.createService({ name: "Synthetic Relay", slug: "synthetic-relay", environment: "sandbox", enabled: true });
    expect(service.slug).toBe("synthetic-relay");
  });

  it("validates lifecycle reasons and required transitions", async () => {
    setDemoRole("ADMIN");
    const resolved = loadDemoState().incidents.find((incident) => incident.status === "MITIGATING")!;
    await expect(demoApi.updateIncident(resolved.id, { version: resolved.version, status: "RESOLVED" })).rejects.toMatchObject({ status: 409, code: "RESOLUTION_REASON_REQUIRED" });
    const mitigated = await demoApi.updateIncident(resolved.id, { version: resolved.version, status: "RESOLVED", resolution_reason: "Synthetic recovery verified." });
    expect(mitigated.status).toBe("RESOLVED");
  });

  it("rejects corrupt storage and reset restores the seed", () => {
    window.localStorage.setItem("sentinel-ai.demo-state.v1", "{bad");
    expect(loadDemoState().incidents).toHaveLength(10);
    resetDemoState();
    expect(loadDemoState().incidents).toHaveLength(10);
  });

  it("deduplicates stable successful fixture records across stored state", async () => {
    const first = await demoApi.importLogs(importForm("success-synthetic.jsonl"), "first");
    expect(first).toMatchObject({ accepted: 10, rejected: 0, duplicates: 0 });
    expect(loadDemoState().logs).toHaveLength(80);

    const repeated = await demoApi.importLogs(importForm("success-synthetic.jsonl"), "second");
    expect(repeated).toMatchObject({ accepted: 0, rejected: 0, duplicates: 10 });
    expect(loadDemoState().logs).toHaveLength(80);
    expect(loadDemoState().batches).toHaveLength(2);
  });

  it("reprocesses partial fixture errors while deduplicating accepted records", async () => {
    const first = await demoApi.importLogs(importForm("partial-synthetic.jsonl"), "partial-first");
    expect(first).toMatchObject({ accepted: 7, rejected: 3, duplicates: 0 });
    expect((await demoApi.ingestion(first.batch_id)).sanitized_errors).toHaveLength(3);

    const repeated = await demoApi.importLogs(importForm("partial-synthetic.jsonl"), "partial-second");
    expect(repeated).toMatchObject({ accepted: 0, rejected: 3, duplicates: 7 });
    expect(loadDemoState().logs).toHaveLength(77);
  });

  it("recognizes seed-backed duplicate-only fixtures and rejects invalid-only fixtures", async () => {
    const before = loadDemoState().logs.length;
    const duplicate = await demoApi.importLogs(importForm("duplicate-synthetic.jsonl"), "duplicate");
    expect(duplicate).toMatchObject({ accepted: 0, rejected: 0, duplicates: 10 });
    expect(loadDemoState().logs).toHaveLength(before);

    const rejected = await demoApi.importLogs(importForm("rejected-synthetic.jsonl"), "rejected");
    expect(rejected).toMatchObject({ accepted: 0, rejected: 6, duplicates: 0 });
    expect((await demoApi.ingestion(rejected.batch_id)).sanitized_errors).toHaveLength(6);
    expect(loadDemoState().logs).toHaveLength(before);
  });

  it("counts duplicate fixture records on the first import after reset", async () => {
    resetDemoState();
    const seededLogs = loadDemoState().logs;

    const result = await demoApi.importLogs(
      importForm("duplicate-synthetic.jsonl", "svc-order", "upload"),
      "duplicate-after-reset",
    );

    expect(result).toMatchObject({ accepted: 0, rejected: 0, duplicates: 10 });
    expect(loadDemoState().logs).toEqual(seededLogs);
    expect(loadDemoState().logs).toHaveLength(70);
  });

  it("reset restores seed records and clears import history and role", async () => {
    await demoApi.importLogs(importForm("success-synthetic.jsonl"), "before-reset");
    await demoApi.createService({ name: "Synthetic Extra", slug: "synthetic-extra", environment: "sandbox", enabled: true });
    setDemoRole("DEVELOPER");

    resetDemoState();

    expect(loadDemoState().services).toHaveLength(5);
    expect(loadDemoState().incidents).toHaveLength(10);
    expect(loadDemoState().logs).toHaveLength(70);
    expect(loadDemoState().batches).toHaveLength(0);
    expect((await demoApi.me()).role).toBe("ADMIN");
  });
});
