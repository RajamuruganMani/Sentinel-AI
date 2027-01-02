import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/incidents",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const mocks = vi.hoisted(() => ({
  incidentCreate: vi.fn(),
  incidents: vi.fn(),
  logs: vi.fn(),
  services: vi.fn(),
  importLogs: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { role: "DEVELOPER", display_name: "Local Developer", id: "developer-1" },
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    createIdempotencyKey: vi.fn(() => "incident-test-key"),
    localApi: {
      ...actual.localApi,
      services: mocks.services,
      incidents: mocks.incidents,
      logs: mocks.logs,
      createIncident: mocks.incidentCreate,
      importLogs: mocks.importLogs,
      ingestion: vi.fn().mockResolvedValue({
        id: "batch-1",
        status: "COMPLETED",
        accepted: 2,
        rejected: 1,
        duplicates: 0,
        sanitized_errors: [{ line: 2, code: "INVALID_ROW" }],
      }),
    },
  };
});

import IncidentsPage from "@/app/incidents/page";
import LogsPage from "@/app/logs/page";
import OverviewPage from "@/app/page";

describe("incident and log workflows", () => {
  it("creates an incident through the Developer dialog", async () => {
    mocks.services.mockResolvedValue([
      { id: "service-1", name: "Order Service", slug: "order-service", environment: "fixture", health: "UNKNOWN", enabled: true, created_at: "2026-12-30T00:00:00Z" },
    ]);
    mocks.incidents.mockResolvedValue({ items: [], next_cursor: null });
    mocks.incidentCreate.mockResolvedValue({ id: "incident-1" });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <IncidentsPage />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Create incident" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Synthetic incident" } });
    fireEvent.change(screen.getByLabelText("Window start"), { target: { value: "2026-12-30T10:00" } });
    fireEvent.change(screen.getByLabelText("Window end"), { target: { value: "2026-12-30T10:10" } });
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(mocks.incidentCreate).toHaveBeenCalled());
    expect(mocks.incidentCreate.mock.calls[0][0]).toMatchObject({
      title: "Synthetic incident",
      environment: "fixture",
      service_id: "service-1",
    });
  });

  it("filters and paginates incident lists", async () => {
    mocks.services.mockResolvedValue([
      { id: "payment-1", name: "Payment Gateway", slug: "payment-gateway", environment: "fixture", health: "UNKNOWN", enabled: true, created_at: "2026-12-30T00:00:00Z" },
    ]);
    mocks.incidents.mockResolvedValue({ items: [], next_cursor: "cursor-next" });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <IncidentsPage />
      </QueryClientProvider>,
    );
    await screen.findByText("No incidents match these filters.");
    await userEvent.selectOptions(screen.getByDisplayValue("All severities"), "P1");
    await waitFor(() => expect(mocks.incidents).toHaveBeenCalledWith(expect.objectContaining({ severity: "P1", limit: "25" })));
    await userEvent.selectOptions(screen.getByLabelText("All services"), "payment-1");
    await waitFor(() => expect(mocks.incidents).toHaveBeenCalledWith(expect.objectContaining({ service: "payment-1" })));
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(mocks.incidents).toHaveBeenCalledWith(expect.objectContaining({ cursor: "cursor-next" })));
  });

  it("renders the bounded log upload dialog and supported fields", async () => {
    mocks.services.mockResolvedValue([
      { id: "service-1", name: "Order Service", slug: "order-service", environment: "fixture", health: "UNKNOWN", enabled: true, created_at: "2026-12-30T00:00:00Z" },
    ]);
    mocks.logs.mockResolvedValue({ items: [], next_cursor: null });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <LogsPage />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Import logs" }));
    expect(screen.getByText(".jsonl, .txt, or .log · maximum 5 MiB")).toBeVisible();
    expect(screen.getByLabelText("Source")).toBeVisible();
    expect(screen.getByLabelText("Source timezone")).toBeVisible();
  });

  it("shows backend log errors without raw traces", async () => {
    mocks.services.mockResolvedValue([]);
    mocks.logs.mockRejectedValue(new Error("Log data unavailable."));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <LogsPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Log data unavailable.");
  });

  it("renders overview with bounded panels and expandable long log text", async () => {
    const longMessage = `Synthetic ${"long-message-".repeat(30)}trace-identifier-${"x".repeat(200)}`;
    mocks.services.mockResolvedValue([
      { id: "service-1", name: "Order Service", slug: "order-processing", environment: "fixture", health: "HEALTHY", enabled: true, created_at: "2026-12-30T00:00:00Z" },
    ]);
    mocks.incidents.mockResolvedValue({
      items: [{
        id: "incident-1",
        service_id: "service-1",
        service_slug: "order-processing",
        environment: "fixture",
        title: "Synthetic incident",
        description: null,
        severity: "P2",
        status: "OPEN",
        origin: "manual",
        window_start: null,
        window_end: null,
        opened_at: "2026-12-30T00:00:00Z",
        last_seen_at: "2026-12-30T00:00:00Z",
        resolved_at: null,
        created_by: null,
        version: 1,
      }],
      next_cursor: null,
    });
    mocks.logs.mockResolvedValue({
      items: [{
        id: "log-1",
        service_id: "service-1",
        source: "fixture",
        source_event_key: "event-1",
        timestamp: "2026-12-30T00:00:00Z",
        level: "ERROR",
        logger: "synthetic.logger",
        message_redacted: longMessage,
        fingerprint: "fingerprint",
        trace_id: `trace-${"x".repeat(200)}`,
        attributes: {},
        ingested_at: "2026-12-30T00:00:00Z",
      }],
      next_cursor: null,
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <OverviewPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeVisible();
    await screen.findByText("ERROR");
    expect(screen.getByRole("heading", { name: "Recent incidents" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Recent imported logs" })).toBeVisible();
    expect(rendered.container.querySelector("summary[title]")).not.toBeNull();
    expect(rendered.container.querySelector("summary[title]")?.getAttribute("title")).toBe(longMessage);
  });
});
