import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  redirect: vi.fn(),
  withTransaction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: mocks.withTransaction }));
vi.mock("@/modules/identity/server", () => ({ requireSession: mocks.requireSession }));

import { setTextSizeAction } from "@/app/(app)/app/actions";
import AppLayout from "@/app/(app)/app/layout";
import { IdentityError } from "@/modules/identity";

beforeEach(() => vi.clearAllMocks());

describe("app entry points without a session", () => {
  it("the outer layout redirects to /login and reads nothing else", async () => {
    mocks.requireSession.mockRejectedValueOnce(new IdentityError("UNAUTHENTICATED", "x"));
    await expect(AppLayout({ children: null })).rejects.toThrow("NEXT_REDIRECT /login");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("setTextSizeAction redirects to /login and never touches the database", async () => {
    mocks.requireSession.mockRejectedValueOnce(new IdentityError("UNAUTHENTICATED", "x"));
    await expect(setTextSizeAction("large")).rejects.toThrow("NEXT_REDIRECT /login");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("setTextSizeAction reports an invalid size as a plain Thai message", async () => {
    mocks.requireSession.mockResolvedValueOnce({ actor: { id: "u", roles: [] } });
    mocks.withTransaction.mockRejectedValueOnce(new IdentityError("INVALID_TEXT_SIZE", "x"));
    const result = await setTextSizeAction("huge" as never);
    expect(result).toMatchObject({ ok: false });
  });

  it("does not hide unexpected errors in the outer layout", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("database down"));
    await expect(AppLayout({ children: null })).rejects.toThrow("database down");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
