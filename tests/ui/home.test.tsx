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
  it("shows the queue card to checkers without a count", async () => {
    const text = await renderFor({ id: "u", roles: ["checker"] });
    expect(text).toContain("คิวงาน");
    expect(text).not.toContain("รอตรวจสอบ");
    expect(text).not.toContain("รออนุมัติ");
    expect(mocks.listByStatus).not.toHaveBeenCalled();
  });

  it("hides the queue card from an approver who cannot review", async () => {
    const text = await renderFor({ id: "u", roles: ["approver"], approverTier: 1 });
    expect(text).not.toContain("คิวงาน");
  });

  it("redirects to /login without a session", async () => {
    mocks.requireActor.mockRejectedValueOnce(new IdentityError("UNAUTHENTICATED", "x"));
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("hides the queue card from someone who cannot review or approve", async () => {
    const text = await renderFor({ id: "u", roles: ["maker"] });
    expect(text).not.toContain("คิวงาน");
    expect(text).not.toContain("งานค้าง");
  });

  it("shows the income tile to people who work with auction records and hides it from system_admin", async () => {
    for (const roles of [["maker"], ["checker"], ["approver"], ["finance_admin"], ["board"]] as const) {
      const text = await renderFor({ id: "u", roles: [...roles], approverTier: 1 });
    expect(text, roles.join()).toContain("รายรับ");
      expect(text, roles.join()).toContain("ประมูล");
      expect(text, roles.join()).toContain("บริจาค");
      cleanup();
    }
    const admin = await renderFor({ id: "u", roles: ["system_admin"] });
    expect(admin).not.toContain("รายรับ");
    expect(admin).not.toContain("ประมูล");
    expect(admin).not.toContain("บริจาค");
  });

  it("hides the quick-tasks heading when the user has no module", async () => {
    const text = await renderFor({ id: "u", roles: [] });
    expect(text).not.toContain("งานที่ใช้บ่อย");
  });

  it("shows the website card only to people with a content role", async () => {
    for (const role of ["content_editor", "content_publisher"] as const) {
      const text = await renderFor({ id: "u", roles: [role] });
      expect(text, role).toContain("เนื้อหาเว็บไซต์");
      cleanup();
    }
    for (const role of ["system_admin", "maker", "board"] as const) {
      const text = await renderFor({ id: "u", roles: [role] });
      expect(text, role).not.toContain("เนื้อหาเว็บไซต์");
      cleanup();
    }
  });

  it("does not query the queue when the user cannot act on it", async () => {
    await renderFor({ id: "u", roles: ["maker"] });
    expect(mocks.listByStatus).not.toHaveBeenCalled();
  });
});
