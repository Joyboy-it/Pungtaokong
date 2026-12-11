import { afterEach, describe, expect, it, vi } from "vitest";
import { LINE_UNLINKED_ERROR_CODES, linePictureUrl, lineProviderConfig, stripLineTokens, verifyLineIdToken, verifyLineProfile } from "@/modules/identity/internal/line-provider";

const VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lineProviderConfig", () => {
  it("stays unset when either channel secret is missing", () => {
    expect(lineProviderConfig({ channelId: "", channelSecret: "secret", baseURL: "http://localhost:3000" })).toBeNull();
    expect(lineProviderConfig({ channelId: "channel", channelSecret: "  ", baseURL: "http://localhost:3000" })).toBeNull();
  });

  it("asks LINE only for the verified user id and does not copy the profile", async () => {
    const config = lineProviderConfig({
      channelId: "channel-id",
      channelSecret: "channel-secret",
      baseURL: "https://fund.example",
    });
    expect(config).toMatchObject({
      providerId: "line",
      authorizationUrl: "https://access.line.me/oauth2/v2.1/authorize",
      tokenUrl: "https://api.line.me/oauth2/v2.1/token",
      scopes: ["openid", "profile"],
      disableSignUp: true,
      overrideUserInfo: false,
      pkce: true,
    });
    expect(config).not.toHaveProperty("discoveryUrl");
    expect(config?.requireIdTokenVerification).not.toBe(true);

    const verified = { sub: "Uabc", aud: "channel-id", name: "จากไลน์", email: "real@example.com" };
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(verified));
    await expect(verifyLineIdToken("id-token", "channel-id", fetchImpl)).resolves.toBe("Uabc");
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(VERIFY_URL);
    expect(init?.method).toBe("POST");
    expect(String(init?.body)).toContain("id_token=id-token");
    expect(String(init?.body)).toContain("client_id=channel-id");

    vi.stubGlobal("fetch", fetchImpl);
    const profile = await config?.getUserInfo?.({ idToken: "id-token" });
    expect(profile).toEqual({ id: "Uabc", sub: "Uabc", email: "Uabc@line.invalid", emailVerified: false });
    expect(profile).not.toHaveProperty("name");
    expect(await config?.mapProfileToUser?.({ id: "Uabc", name: "จากไลน์", email: "real@example.com", emailVerified: false })).toEqual({});
    expect(LINE_UNLINKED_ERROR_CODES).toEqual(["signup_disabled", "account_not_linked"]);
  });

  it("keeps a LINE profile picture and drops a picture from any other host", async () => {
    const picture = "https://profile.line-scdn.net/abc";
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({ sub: "Uabc", aud: "channel-id", picture, name: "จากไลน์" }));
    await expect(verifyLineProfile("id-token", "channel-id", fetchImpl)).resolves.toEqual({
      sub: "Uabc",
      picture,
      displayName: "จากไลน์",
    });
    expect(linePictureUrl("http://profile.line-scdn.net/abc")).toBeNull();
    expect(linePictureUrl("https://evil.example/abc")).toBeNull();
    const rejected = vi.fn<typeof fetch>(async () => jsonResponse({ sub: "Uabc", aud: "channel-id", picture: "https://evil.example/abc" }));
    await expect(verifyLineProfile("id-token", "channel-id", rejected)).resolves.toEqual({
      sub: "Uabc",
      picture: null,
      displayName: null,
    });
  });

  it("returns no profile when LINE rejects the token, the audience differs, or sub is missing", async () => {
    const config = lineProviderConfig({
      channelId: "channel-id",
      channelSecret: "channel-secret",
      baseURL: "https://fund.example",
    });
    const cases = [
      jsonResponse({ error: "invalid_request" }, 400),
      jsonResponse({ sub: "Uabc", aud: "other-channel" }),
      jsonResponse({ aud: "channel-id", name: "จากไลน์" }),
    ];
    for (const response of cases) {
      vi.stubGlobal("fetch", vi.fn(async () => response.clone()));
      expect(await config?.getUserInfo?.({ idToken: "id-token" })).toBeNull();
    }
    vi.stubGlobal("fetch", vi.fn());
    expect(await config?.getUserInfo?.({})).toBeNull();
  });
});

describe("stripLineTokens", () => {
  it("drops LINE tokens and leaves every other field and every other provider alone", () => {
    const line = stripLineTokens({
      providerId: "line",
      accountId: "Uabc",
      userId: "user-1",
      accessToken: "access",
      refreshToken: "refresh",
      idToken: "id",
      scope: "openid",
    });
    expect(line).toMatchObject({
      providerId: "line",
      accountId: "Uabc",
      userId: "user-1",
      accessToken: null,
      refreshToken: null,
      idToken: null,
      scope: "openid",
    });
    const credential = { providerId: "credential", accessToken: "keep", password: "hash" };
    expect(stripLineTokens(credential)).toEqual(credential);
  });
});
