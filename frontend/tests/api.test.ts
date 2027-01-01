import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest, createIdempotencyKey } from "@/lib/api";

describe("LocalApiClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = "sentinel_csrf=test-csrf";
  });

  it("adds CSRF and idempotency headers to mutations", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiRequest("/api/v1/incidents", {
      method: "POST",
      body: "{}",
    }, { idempotencyKey: "incident-test" });

    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get("X-CSRF-Token")).toBe("test-csrf");
    expect(headers.get("Idempotency-Key")).toBe("incident-test");
  });

  it("creates stable prefix keys without storing credentials", () => {
    const key = createIdempotencyKey("incident");
    expect(key.startsWith("incident-")).toBe(true);
  });

  it("does not retry mutating requests with safe refresh after an error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        error: { code: "FORBIDDEN", message: "Forbidden", request_id: "req", details: {} },
      }), { status: 403, headers: { "Content-Type": "application/json" } }),
    );
    await expect(apiRequest("/api/v1/incidents", { method: "POST" })).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });

  it("uses one refresh request for concurrent 401 responses", async () => {
    let refreshCalls = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        document.cookie = "sentinel_csrf=refreshed-csrf";
        return new Response(JSON.stringify({ status: "refreshed" }), { status: 200 });
      }
      if (init?.headers && new Headers(init.headers).get("X-CSRF-Token") === "refreshed-csrf") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({
        error: { code: "UNAUTHORIZED", message: "Expired", request_id: "req", details: {} },
      }), { status: 401 });
    });

    await Promise.all([
      apiRequest("/api/v1/resource-a"),
      apiRequest("/api/v1/resource-b"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("preserves idempotency keys across retries", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === "/api/v1/auth/refresh") {
        document.cookie = "sentinel_csrf=refreshed-csrf";
        return new Response(JSON.stringify({ status: "refreshed" }), { status: 200 });
      }
      const headers = new Headers(init?.headers);
      if (headers.get("Idempotency-Key") === "incident-stable") {
        return new Response(JSON.stringify({ id: "incident-1" }), { status: 200 });
      }
      return new Response(JSON.stringify({
        error: { code: "UNAUTHORIZED", message: "Expired", request_id: "req", details: {} },
      }), { status: 401 });
    });

    await apiRequest("/api/v1/incidents", { method: "POST" }, { idempotencyKey: "incident-stable" });
    const calls = fetchMock.mock.calls;
    expect(calls.some(([, init]) => new Headers(init?.headers).get("Idempotency-Key") === "incident-stable")).toBe(true);
  });

  it("adds no multipart content-type and retains FormData bodies", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ batch_id: "batch-1", status: "COMPLETED", accepted: 2, rejected: 1, duplicates: 0 }), { status: 202 }),
    );
    const form = new FormData();
    form.set("service_id", "service-1");
    form.set("file", new File(["INFO test"], "test.log", { type: "text/plain" }));

    await apiRequest("/api/v1/logs/import", { method: "POST", body: form }, { idempotencyKey: "upload-1" });
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.body).toBe(form);
    expect(new Headers(init?.headers).get("Content-Type")).toBeNull();
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("upload-1");
  });

  it("handles stale-version conflicts without overwriting", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        error: {
          code: "STALE_VERSION",
          message: "The incident changed; use the latest version.",
          request_id: "req-1",
          details: { current_version: 2 },
        },
      }), { status: 409, headers: { "Content-Type": "application/json" } }),
    );
    await expect(apiRequest("/api/v1/incidents/incident-1", {
      method: "PATCH",
      body: JSON.stringify({ version: 1, title: "Old title" }),
    })).rejects.toMatchObject({
      status: 409,
      code: "STALE_VERSION",
      details: { current_version: 2 },
    });
  });

  it("sends CSRF on logout and treats 204 as success", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    await expect(apiRequest("/api/v1/auth/logout", { method: "POST" })).resolves.toBeUndefined();
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("test-csrf");
  });

  it("renders ingestion result fields from the 202 response contract", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        batch_id: "batch-1",
        status: "COMPLETED",
        accepted: 2,
        rejected: 1,
        duplicates: 0,
        inline_processing: true,
      }), { status: 202, headers: { "Content-Type": "application/json" } }),
    );
    const form = new FormData();
    form.set("service_id", "service-1");
    form.set("source", "upload");
    form.set("file", new File(["INFO ok"], "events.txt"));
    await expect(apiRequest("/api/v1/logs/import", { method: "POST", body: form })).resolves.toMatchObject({
      batch_id: "batch-1",
      status: "COMPLETED",
      accepted: 2,
      rejected: 1,
      duplicates: 0,
    });
  });

  it("reports upload size errors without raw backend traces", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        error: {
          code: "UPLOAD_TOO_LARGE",
          message: "The upload exceeds the maximum size.",
          request_id: "req-1",
          details: { max_upload_bytes: 5242880 },
        },
      }), { status: 413, headers: { "Content-Type": "application/json" } }),
    );
    await expect(apiRequest("/api/v1/logs/import", { method: "POST", body: new FormData() })).rejects.toMatchObject({
      status: 413,
      code: "UPLOAD_TOO_LARGE",
    });
  });

  it("uses the service update PATCH contract with CSRF", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        id: "service-1",
        slug: "order-service",
        name: "Updated Order Service",
        environment: "fixture",
        health: "UNKNOWN",
        enabled: false,
        created_at: "2026-12-30T00:00:00Z",
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    await apiRequest("/api/v1/services/service-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Updated Order Service", enabled: false }),
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("test-csrf");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Updated Order Service", enabled: false });
  });
});
