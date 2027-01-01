import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/services",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { role: "ADMIN", display_name: "Local Admin", id: "admin-1" }, loading: false, logout: vi.fn() }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    localApi: {
      services: vi.fn().mockResolvedValue([
        { id: "service-1", name: "Order Service", slug: "order-service", environment: "fixture", health: "UNKNOWN", enabled: true, created_at: "2026-12-30T00:00:00Z" },
      ]),
    },
  };
});

import ServicesPage from "@/app/services/page";

describe("Admin RBAC controls", () => {
  it("shows create and edit controls for Admin users", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ServicesPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Order Service")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add service" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Edit" })).toBeVisible();
  });
});
