import { describe, expect, it, vi } from "vitest";
import { exchangeLineCode, lineCodeChallenge, lineInviteAuthorizeUrl } from "@/modules/identity/internal/line-invite-oauth";

const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe("lineInviteAuthorizeUrl", () => {
  it("uses the published PKCE example and puts the invite token in state", () => {
    expect(lineCodeChallenge(VERIFIER)).toBe(CHALLENGE);
    const url = new URL(
      lineInviteAuthorizeUrl({
        channelId: "channel-id",
        redirectUri: "https://pungtaokong.com/line-link/callback",
        token: "invite-token",
        verifier: VERIFIER,
      }),
    );
    expect(url.origin + url.pathname).toBe("https://access.line.me/oauth2/v2.1/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("channel-id");
    expect(url.searchParams.get("redirect_uri")).toBe("https://pungtaokong.com/line-link/callback");
    expect(url.searchParams.get("state")).toBe("invite-token");
    expect(url.searchParams.get("scope")).toBe("openid profile");
    expect(url.searchParams.get("code_challenge")).toBe(CHALLENGE);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });
});

describe("exchangeLineCode", () => {
  it("posts the verifier and returns the id token", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ id_token: "header.payload.sig" }));
    await expect(
      exchangeLineCode(
        {
          channelId: "channel-id",
          channelSecret: "channel-secret",
          redirectUri: "https://pungtaokong.com/line-link/callback",
          code: "auth-code",
          verifier: VERIFIER,
        },
        fetchImpl,
      ),
    ).resolves.toBe("header.payload.sig");
    const [, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(init?.body)).toContain("code=auth-code");
    expect(String(init?.body)).toContain(`code_verifier=${VERIFIER}`);
    expect(String(init?.body)).toContain("client_secret=channel-secret");
  });

  it("returns null when LINE rejects the code", async () => {
    const fetchImpl = vi.fn(async () => new Response("no", { status: 400 }));
    await expect(
      exchangeLineCode(
        {
          channelId: "channel-id",
          channelSecret: "channel-secret",
          redirectUri: "https://pungtaokong.com/line-link/callback",
          code: "bad",
          verifier: VERIFIER,
        },
        fetchImpl,
      ),
    ).resolves.toBeNull();
  });
});
