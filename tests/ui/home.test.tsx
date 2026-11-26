// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({ requireSession: vi.fn(), listByStatus: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity/server", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/modules/approval", () => ({ approval: { listByStatus: mocks.listByStatus } }));

import HomePage from "@/app/(app)/app/(guarded)/page";

async function renderFor(actor: Actor) {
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

  it("tells a user with no queue permission that there is nothing to do, without querying", async () => {
    const text = await renderFor({ id: "u", roles: ["maker"] });
    expect(text).toContain("ยังไม่มีงานที่ต้องทำ");
    expect(mocks.listByStatus).not.toHaveBeenCalled();
  });
});
