import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseEmbedConsent, serializeEmbedConsent } from "@/app/(public)/(site)/consent";

const jar = vi.hoisted(() => ({
  value: undefined as string | undefined,
  set: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "pungtaokong-consent" && jar.value !== undefined ? { name, value: jar.value } : undefined),
    set: jar.set,
  }),
}));

import { readEmbedConsent } from "@/app/(public)/(site)/consent.server";
import { setEmbedConsentAction } from "@/app/(public)/(site)/consent-action";

describe("parseEmbedConsent", () => {
  it("reads legacy v1 cookies with youtube disabled by default", () => {
    expect(parseEmbedConsent("1.f0.m0")).toEqual({ status: "set", facebook: false, maps: false, youtube: false });
    expect(parseEmbedConsent("1.f1.m0")).toEqual({ status: "set", facebook: true, maps: false, youtube: false });
    expect(parseEmbedConsent("1.f0.m1")).toEqual({ status: "set", facebook: false, maps: true, youtube: false });
    expect(parseEmbedConsent("1.f1.m1")).toEqual({ status: "set", facebook: true, maps: true, youtube: false });
  });

  it("reads v2 cookies including youtube choice", () => {
    expect(parseEmbedConsent("2.f0.m0.y0")).toEqual({ status: "set", facebook: false, maps: false, youtube: false });
    expect(parseEmbedConsent("2.f1.m0.y1")).toEqual({ status: "set", facebook: true, maps: false, youtube: true });
    expect(parseEmbedConsent("2.f1.m1.y1")).toEqual({ status: "set", facebook: true, maps: true, youtube: true });
  });

  it("treats a missing, forged, or unknown-version value as no choice yet", () => {
    expect(parseEmbedConsent(undefined)).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("1.f1.m2")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("nope")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("2.f1.m1")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("3.f1.m1.y1")).toEqual({ status: "unknown" });
  });
});

describe("serializeEmbedConsent", () => {
  it("serializes choices as v2", () => {
    expect(serializeEmbedConsent({ facebook: true, maps: false })).toBe("2.f1.m0.y0");
    expect(serializeEmbedConsent({ facebook: true, maps: false, youtube: true })).toBe("2.f1.m0.y1");
  });
});

describe("embed consent cookie", () => {
  beforeEach(() => {
    jar.value = undefined;
    jar.set.mockClear();
  });

  it("writes pungtaokong-consent v2 when flags are booleans", async () => {
    const result = await setEmbedConsentAction({ facebook: true, maps: false });
    expect(result).toEqual({ ok: true });
    expect(jar.set).toHaveBeenCalledWith("pungtaokong-consent", "2.f1.m0.y0", {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 180,
    });
  });

  it("preserves existing choices when toggling only youtube", async () => {
    jar.value = "1.f1.m0";
    const result = await setEmbedConsentAction({ youtube: true });
    expect(result).toEqual({ ok: true });
    expect(jar.set).toHaveBeenCalledWith("pungtaokong-consent", "2.f1.m0.y1", {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 180,
    });
  });

  it("does not write when a flag is not a boolean", async () => {
    const result = await setEmbedConsentAction({ facebook: "yes", maps: false } as unknown as {
      facebook: boolean;
      maps: boolean;
    });
    expect(result).toEqual({ ok: false });
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("reads the stored choice and a missing cookie as no choice", async () => {
    jar.value = "1.f0.m1";
    expect(await readEmbedConsent()).toEqual({ status: "set", facebook: false, maps: true, youtube: false });
    jar.value = "2.f0.m0.y1";
    expect(await readEmbedConsent()).toEqual({ status: "set", facebook: false, maps: false, youtube: true });
    jar.value = undefined;
    expect(await readEmbedConsent()).toEqual({ status: "unknown" });
  });
});
