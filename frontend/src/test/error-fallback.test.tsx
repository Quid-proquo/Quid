import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorFallback } from "@/components/errors/ErrorFallback";
import { ApiError } from "@/lib/api/errors";
import { ApiSessionExpiredError } from "@/lib/api/client";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

describe("FE-091 ErrorFallback", () => {
  it("shows a mapped message, not the raw error text, and retries", () => {
    const reset = vi.fn();
    const error = new ApiError({ status: 500, code: "INTERNAL_ERROR", message: "SQL timeout on users", requestId: "req-42" });
    render(<ErrorFallback error={error} reset={reset} segment="hunter" recovery={{ href: "/hunter/mission-board", label: "Mission board" }} />);

    expect(screen.getByText("Something went wrong on our side")).toBeInTheDocument();
    expect(screen.queryByText(/SQL timeout/)).not.toBeInTheDocument();
    expect(screen.getByTestId("error-reference")).toHaveTextContent("req-42");
    expect(screen.getByRole("link", { name: "Mission board" })).toHaveAttribute("href", "/hunter/mission-board");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalled();
  });

  it("offers wallet reconnection for an expired session", () => {
    render(<ErrorFallback error={new ApiSessionExpiredError()} reset={vi.fn()} segment="creator" />);
    expect(screen.getByRole("link", { name: "Reconnect wallet" })).toHaveAttribute("href", "/connect-wallet");
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("shows the digest for server-rendered errors", () => {
    const error = Object.assign(new Error("x"), { digest: "abc123" });
    render(<ErrorFallback error={error} reset={vi.fn()} segment="app" />);
    expect(screen.getByTestId("error-reference")).toHaveTextContent("abc123");
  });
});
