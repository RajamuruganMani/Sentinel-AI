import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace }),
}));

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status = 0, message = "") {
      super(message);
      this.status = status;
    }
  },
  localApi: { me: mocks.me, login: mocks.login, logout: mocks.logout },
}));

import { AuthProvider, useAuth } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { ApiError } from "@/lib/api";

function Harness() {
  const auth = useAuth();
  return (
    <button
      type="button"
      onClick={() => void auth.logout()}
    >
      {auth.user?.display_name ?? "No user"}
    </button>
  );
}

describe("authentication and protected routes", () => {
  beforeEach(() => {
    replace.mockReset();
    mocks.me.mockReset();
    mocks.login.mockReset();
    mocks.logout.mockReset();
  });

  it("restores an authenticated session through /auth/me", async () => {
    mocks.me.mockResolvedValue({
      id: "user-1",
      email: "developer@example.test",
      display_name: "Local Developer",
      role: "DEVELOPER",
      is_active: true,
      created_at: "2026-12-30T00:00:00Z",
      last_login_at: null,
    });
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><Harness /></AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "Local Developer" })).toBeVisible();
  });

  it("clears private query cache and user state on logout", async () => {
    mocks.me.mockResolvedValue({
      id: "user-1",
      email: "developer@example.test",
      display_name: "Local Developer",
      role: "DEVELOPER",
      is_active: true,
      created_at: "2026-12-30T00:00:00Z",
      last_login_at: null,
    });
    mocks.logout.mockResolvedValue(undefined);
    const queryClient = new QueryClient();
    queryClient.setQueryData(["private"], { secret: "cached" });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><Harness /></AuthProvider>
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Local Developer" }));
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
    expect(queryClient.getQueryData(["private"])).toBeUndefined();
  });

  it("redirects a protected shell to login after an unauthenticated session", async () => {
    mocks.me.mockRejectedValue(new Error("Unauthorized"));
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AppShell><div>Private content</div></AppShell>
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });

  it("clears stale auth state and marks a restart-expired session", async () => {
    mocks.me.mockRejectedValue(new ApiError(401, "UNAUTHORIZED", "The session ended"));
    const queryClient = new QueryClient();
    queryClient.setQueryData(["private"], { secret: "cached" });

    function SessionHarness() {
      const auth = useAuth();
      return (
        <div>
          <span>{auth.user?.display_name ?? "Signed out"}</span>
          <span>{auth.sessionExpired ? "Session expired" : "Session current"}</span>
        </div>
      );
    }

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><SessionHarness /></AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Session expired")).toBeVisible();
    expect(queryClient.getQueryData(["private"])).toBeUndefined();
  });
});
