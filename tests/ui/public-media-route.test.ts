import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock("@/modules/site-content", () => ({
  siteContent: { readPublishedMedia: mocks.read },
  SiteContentError: class SiteContentError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.name = "SiteContentError";
      this.code = code;
    }
  },
}));

import { GET } from "@/app/(public)/media/[id]/route";

const ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("public media route", () => {
  it("caches a published image for a year because its id never changes", async () => {
    mocks.read.mockResolvedValue({ mime: "image/webp", fileName: "logo.webp", bytes: new Uint8Array([1, 2, 3]) });
    const response = await GET(new Request(`https://pungtaokong.com/media/${ID}`), { params: Promise.resolve({ id: ID }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("Content-Disposition")).toBeNull();
  });

  it("adds Content-Disposition attachment when ?download=1 is requested", async () => {
    mocks.read.mockResolvedValue({ mime: "image/webp", fileName: "งานบุญ 2569.jpg", bytes: new Uint8Array([1, 2, 3]) });
    const response = await GET(new Request(`https://pungtaokong.com/media/${ID}?download=1`), { params: Promise.resolve({ id: ID }) });
    expect(response.status).toBe(200);
    const disposition = response.headers.get("Content-Disposition") ?? "";
    expect(disposition).toContain("attachment;");
    expect(disposition).toContain(".webp");
    expect(disposition).toContain("filename*=UTF-8''");
  });

  it("serves a 600px thumbnail only for the allowlisted ?w=600 parameter", async () => {
    mocks.read.mockResolvedValue({ mime: "image/webp", fileName: "photo.webp", bytes: new Uint8Array([4, 5]) });
    const thumbRes = await GET(new Request(`https://pungtaokong.com/media/${ID}?w=600`), { params: Promise.resolve({ id: ID }) });
    expect(thumbRes.status).toBe(200);
    expect(mocks.read).toHaveBeenCalledWith(ID, { thumb: true });

    mocks.read.mockClear();
    await GET(new Request(`https://pungtaokong.com/media/${ID}?w=9999`), { params: Promise.resolve({ id: ID }) });
    expect(mocks.read).toHaveBeenCalledWith(ID);
  });
});
