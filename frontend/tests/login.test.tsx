import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: vi.fn().mockRejectedValue(new Error("Sign-in failed")),
    sessionExpired: true,
    clearSessionExpired: vi.fn(),
  }),
}));

import LoginPage from "@/app/login/page";

describe("LoginPage", () => {
  it("shows a backend restart session-expired message", () => {
    render(<LoginPage />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your session ended when the backend restarted",
    );
  });
  it("validates required login fields accessibly", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your email address.");
  });

  it("validates password length and offers password visibility", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByLabelText("Email"), "developer@example.test");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid password.");
  });
});
