import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  complete: vi.fn(),
  exchange: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  withTransaction: (fn: (tx: unknown) => unknown) => fn({}),
}));
vi.mock("@/modules/identity", async () => {
  const actual = await vi.importActual<typeof import("@/modules/identity")>("@/modules/identity");
  return {
    ...actual,
    readLineLinkInvite: mocks.read,
    completeLineLinkInvite: mocks.complete,
  };
});
vi.mock("@/modules/identity/internal/line-invite-oauth", () => ({
  exchangeLineCode: mocks.exchange,
}));
vi.mock("@/modules/identity/internal/line-provider", () => ({
  verifyLineProfile: mocks.verify,
}));

import { IdentityError } from "@/modules/identity";
import { GET } from "@/app/(public)/line-link/callback/route";

beforeEach(() => {
  vi.clearAllMocks();
  process.env.LINE_LOGIN_CHANNEL_ID = "channel-id";
  process.env.LINE_LOGIN_CHANNEL_SECRET = "channel-secret";
  process.env.BETTER_AUTH_URL = "https://pungtaokong.com";
});

describe("line invite callback", () => {
  it("links the verified LINE user and does not set a session cookie", async () => {
    mocks.read.mockResolvedValue({ userId: "user-1", actorId: "admin-1", reason: "สแกน", verifier: "verifier" });
    mocks.exchange.mockResolvedValue("id-token");
    mocks.verify.mockResolvedValue({
      sub: "Uabc",
      picture: "https://profile.line-scdn.net/abc",
      displayName: "ชื่อในไลน์",
    });
    const response = await GET(new Request("https://pungtaokong.com/line-link/callback?code=auth-code&state=invite-token"));
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.text()).toContain("ผูก LINE แล้ว");
    expect(mocks.complete).toHaveBeenCalledWith({}, "invite-token", "Uabc", "https://profile.line-scdn.net/abc", "ชื่อในไลน์");
    expect(mocks.exchange).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "auth-code",
        verifier: "verifier",
        redirectUri: "https://pungtaokong.com/line-link/callback",
      }),
    );
  });

  it("keeps the invite path when that LINE account is already taken", async () => {
    mocks.read.mockResolvedValue({ userId: "user-1", actorId: "admin-1", reason: "สแกน", verifier: "verifier" });
    mocks.exchange.mockResolvedValue("id-token");
    mocks.verify.mockResolvedValue({ sub: "Uabc", picture: null, displayName: null });
    mocks.complete.mockRejectedValue(new IdentityError("LINE_TAKEN", "taken"));
    const response = await GET(new Request("https://pungtaokong.com/line-link/callback?code=auth-code&state=invite-token"));
    expect(await response.text()).toContain("ถูกใช้กับเจ้าหน้าที่คนอื่นแล้ว");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
