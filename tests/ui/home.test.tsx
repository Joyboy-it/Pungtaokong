// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  requireActor: vi.fn(),
  listByStatus: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity/server", () => ({
  requireSession: mocks.requireSession,
  requireActor: mocks.requireActor,
}));
vi.mock("@/modules/approval", () => ({ approval: { listByStatus: mocks.listByStatus } }));

import HomePage from "@/app/(app)/app/(guarded)/page";
import { IdentityError } from "@/modules/identity";

async function renderFor(actor: Actor) {
  mocks.requireActor.mockResolvedValueOnce(actor);
  mocks.requireSession.mockResolvedValueOnce({ actor, name: "สมหญิง", email: "x@y.z", twoFactorEnabled: true });
  const { container } = render(await HomePage());
  return container.textContent ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listByStatus.mockImplementation(async (_tx: unknown, status: string) =>
    status === "pending_review" ? [{}, {}, {}] : [{}, {}],
  );
});
afterEach(cleanup);

describe("home", () => {
  it("greets the user by name with a Thai date", async () => {
    const text = await renderFor({ id: "u", roles: ["maker"] });
    expect(text).toContain("สวัสดี สมหญิง");
    expect(text).toMatch(/\d{1,2} [ก-๙.]+ 25\d\d/);
  });

  it("shows the review count only to checkers", async () => {
    const text = await renderFor({ id: "u", roles: ["checker"] });
    expect(text).toContain("รอตรวจสอบ 3 รายการ");
    expect(text).not.toContain("รออนุมัติ");
    expect(mocks.listByStatus).toHaveBeenCalledTimes(1);
  });

  it("shows the approval count only to approvers", async () => {
    const text = await renderFor({ id: "u", roles: ["approver"], approverTier: 1 });
    expect(text).toContain("รออนุมัติ 2 รายการ");
    expect(text).not.toContain("รอตรวจสอบ");
  });

  it("checks two-factor itself and does not read the queues when it is required", async () => {
    mocks.requireActor.mockRejectedValueOnce(new IdentityError("TWO_FACTOR_REQUIRED", "x"));
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT /app/account/security?reason=2fa");
    expect(mocks.listByStatus).not.toHaveBeenCalled();
  });

  it("redirects to /login without a session", async () => {
    mocks.requireActor.mockRejectedValueOnce(new IdentityError("UNAUTHENTICATED", "x"));
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("tells a user with no queue permission that there is nothing to do, without querying", async () => {
    const text = await renderFor({ id: "u", roles: ["maker"] });
    expect(text).toContain("ยังไม่มีงานที่ต้องทำ");
    expect(mocks.listByStatus).not.toHaveBeenCalled();
  });
});
