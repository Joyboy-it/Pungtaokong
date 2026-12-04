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
  it("reads the four stored choices", () => {
    expect(parseEmbedConsent("1.f0.m0")).toEqual({ status: "set", facebook: false, maps: false });
    expect(parseEmbedConsent("1.f1.m0")).toEqual({ status: "set", facebook: true, maps: false });
    expect(parseEmbedConsent("1.f0.m1")).toEqual({ status: "set", facebook: false, maps: true });
    expect(parseEmbedConsent("1.f1.m1")).toEqual({ status: "set", facebook: true, maps: true });
  });

  it("treats a missing, forged, or unknown-version value as no choice yet", () => {
    expect(parseEmbedConsent(undefined)).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("1.f1.m2")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("nope")).toEqual({ status: "unknown" });
    expect(parseEmbedConsent("2.f1.m1")).toEqual({ status: "unknown" });
  });
});

describe("serializeEmbedConsent", () => {
  it("stores Facebook without Maps as 1.f1.m0", () => {
    expect(serializeEmbedConsent({ facebook: true, maps: false })).toBe("1.f1.m0");
  });
});

describe("embed consent cookie", () => {
  beforeEach(() => {
    jar.value = undefined;
    jar.set.mockClear();
  });

  it("writes pungtaokong-consent when both flags are booleans", async () => {
    const result = await setEmbedConsentAction({ facebook: true, maps: false });
    expect(result).toEqual({ ok: true });
    expect(jar.set).toHaveBeenCalledWith("pungtaokong-consent", "1.f1.m0", {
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
    expect(await readEmbedConsent()).toEqual({ status: "set", facebook: false, maps: true });
    jar.value = undefined;
    expect(await readEmbedConsent()).toEqual({ status: "unknown" });
  });
});
