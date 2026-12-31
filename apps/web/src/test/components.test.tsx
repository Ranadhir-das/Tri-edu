import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StatusBadge, inferStatusVariant } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, PermissionDeniedView } from "@/components/ui/StateViews";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TriEduMark, TriEduWordmark } from "@/components/brand/TriEduLogo";

describe("Design System UI Components", () => {
  it("maps operational status variants accurately", () => {
    expect(inferStatusVariant("ACTIVE")).toBe("success");
    expect(inferStatusVariant("SUSPENDED")).toBe("danger");
    expect(inferStatusVariant("PENDING")).toBe("warning");
    render(<StatusBadge label="PENDING_VERIFICATION" />);
    expect(document.body.contains(screen.getByText("Pending review"))).toBe(true);
  });

  it("renders accessible ErrorBanner with request ID and retry handler", () => {
    const onRetry = vi.fn();
    render(<ErrorBanner message="Forbidden action" requestId="req-001" onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("Forbidden action");
    expect(document.body.contains(screen.getByText(/req-001/))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders honest EmptyState and clear 403 PermissionDeniedView", () => {
    render(<EmptyState title="No classes yet" description="Scheduled for Gate F" />);
    expect(document.body.contains(screen.getByText("No classes yet"))).toBe(true);

    render(<PermissionDeniedView contextLabel="Teacher" />);
    expect(document.body.contains(screen.getByText(/403 — Access Denied/i))).toBe(true);
    expect(document.body.contains(screen.getByText(/Active context: Teacher/i))).toBe(true);
  });

  it("renders ConfirmDialog only when open and triggers confirm action", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open={true}
        title="Suspend Institute?"
        description="Revokes all active sessions."
        confirmLabel="Confirm Suspension"
        danger={true}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(document.body.contains(screen.getByRole("dialog"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Confirm Suspension" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renders the Tri-Edu Trio Logo mark and wordmark cleanly", () => {
    render(
      <div>
        <TriEduMark size={40} variant="navy" decorative={false} />
        <TriEduWordmark variant="teal" subtitle="Teacher · Student · Parent" />
      </div>,
    );
    expect(screen.getByRole("img", { name: /Tri-Edu logo: Teacher, Student, and Parent triad/i })).toBeTruthy();
    expect(document.body.contains(screen.getByText(/Teacher · Student · Parent/))).toBe(true);
  });
});
