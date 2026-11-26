import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireActor: vi.fn(), redirect: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));

import GuardedLayout from "@/app/(app)/app/(guarded)/layout";
import { IdentityError } from "@/modules/identity";

beforeEach(() => vi.clearAllMocks());

describe("guarded layout", () => {
  it("renders its children when the actor passes the checks", async () => {
    mocks.requireActor.mockResolvedValueOnce({ id: "u", roles: ["maker"] });
    const result = await GuardedLayout({ children: "ok" });
    expect(result).toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("redirects to /login when unauthenticated", async () => {
    mocks.requireActor.mockRejectedValueOnce(new IdentityError("UNAUTHENTICATED", "x"));
    await expect(GuardedLayout({ children: null })).rejects.toThrow("NEXT_REDIRECT /login");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("redirects to the security page when two-factor is required", async () => {
    mocks.requireActor.mockRejectedValueOnce(new IdentityError("TWO_FACTOR_REQUIRED", "x"));
    await expect(GuardedLayout({ children: null })).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/app/account/security?reason=2fa");
  });

  it("does not hide unexpected errors", async () => {
    mocks.requireActor.mockRejectedValueOnce(new Error("database down"));
    await expect(GuardedLayout({ children: null })).rejects.toThrow("database down");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
