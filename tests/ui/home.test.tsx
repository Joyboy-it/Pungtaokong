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
vi.mock("@/modules/identity", async () => {
  const actual = await vi.importActual<typeof import("@/modules/identity")>("@/modules/identity");
  return { ...actual, getLanguage: async () => "th" as const };
});
vi.mock("@/modules/identity/server", () => ({
  requireSession: mocks.requireSession,
  requireActor: mocks.requireActor,
}));
vi.mock("@/modules/approval", () => ({ approval: { listByStatus: mocks.listByStatus } }));
vi.mock("@/modules/expenses", () => ({ expenses: { list: vi.fn(async () => ({ rows: [], total: 0 })) } }));

import HomePage from "@/app/(app)/app/(guarded)/page";
import { IdentityError } from "@/modules/identity";

async function renderFor(actor: Actor) {
  mocks.requireActor.mockResolvedValueOnce(actor);
  mocks.requireSession.mockResolvedValueOnce({ actor, name: "สมหญิง", email: "x@y.z" });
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

  it("redirects to /login without a session", async () => {
    mocks.requireActor.mockRejectedValueOnce(new IdentityError("UNAUTHENTICATED", "x"));
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("shows a Thai clock in the greeting card", async () => {
    const text = await renderFor({ id: "u", roles: ["maker"] });
    expect(text).toContain("เวลาประเทศไทย");
    expect(text).toMatch(/\d{2}:\d{2}/);
  });

  it("shows the pending-work count on the queue tile only for a user who can act on it", async () => {
    const checker = await renderFor({ id: "u", roles: ["checker"] });
    expect(checker).toContain("งานค้าง 3 รายการ");
    cleanup();
    const maker = await renderFor({ id: "u", roles: ["maker"] });
    expect(maker).not.toContain("งานค้าง");
    expect(maker).not.toContain("คิวงาน");
  });

  it("hides the pending-work badge when nothing is pending", async () => {
    mocks.listByStatus.mockResolvedValue([]);
    const text = await renderFor({ id: "u", roles: ["checker"] });
    expect(text).toContain("คิวงาน");
    expect(text).not.toContain("งานค้าง");
  });

  it("adds both queues for someone who reviews and approves", async () => {
    const text = await renderFor({ id: "u", roles: ["checker", "approver"], approverTier: 1 });
    expect(text).toContain("งานค้าง 5 รายการ");
  });

  it("shows the income tile to people who work with auction records and hides it from system_admin", async () => {
    for (const roles of [["maker"], ["checker"], ["approver"], ["finance_admin"], ["board"]] as const) {
      const text = await renderFor({ id: "u", roles: [...roles], approverTier: 1 });
      expect(text, roles.join()).toContain("รายรับ");
      cleanup();
    }
    const admin = await renderFor({ id: "u", roles: ["system_admin"] });
    expect(admin).not.toContain("รายรับ");
  });

  it("hides the quick-tasks heading when the user has no module", async () => {
    const text = await renderFor({ id: "u", roles: [] });
    expect(text).not.toContain("งานที่ใช้บ่อย");
  });

  it("tells a user with no queue permission that there is nothing to do, without querying", async () => {
    const text = await renderFor({ id: "u", roles: ["maker"] });
    expect(text).toContain("ยังไม่มีงานที่ต้องทำ");
    expect(mocks.listByStatus).not.toHaveBeenCalled();
  });
});
