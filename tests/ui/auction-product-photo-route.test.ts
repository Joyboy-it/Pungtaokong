import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const state = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  setPhoto: vi.fn(),
  removePhoto: vi.fn(),
  openPhoto: vi.fn(),
}));

vi.mock("@/modules/identity/server", () => ({ requireActor: state.requireActor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: state.withTransaction,
}));
vi.mock("@/modules/auction", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/modules/auction")>();
  return {
    ...real,
    auction: {
      ...real.auction,
      products: { ...real.auction.products, setPhoto: state.setPhoto, removePhoto: state.removePhoto, openPhoto: state.openPhoto },
    },
  };
});

import { DELETE, GET, POST } from "@/app/(app)/app/(guarded)/auction/products/[id]/photo/route";
import { AuctionError } from "@/modules/auction";
import { DocumentError, MAX_DOCUMENT_BYTES } from "@/modules/documents";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";

const ID = randomUUID();
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const actor = (roles: Actor["roles"]): Actor => ({ id: randomUUID(), roles });
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function upload(file: { name: string; bytes: Uint8Array } | null, headers?: Record<string, string>) {
  const form = new FormData();
  if (file) form.set("file", new File([file.bytes as BlobPart], file.name, { type: "image/jpeg" }));
  return new Request(`http://localhost/app/auction/products/${ID}/photo`, { method: "POST", body: form, headers });
}
const get = (id: string = ID) => GET(new Request(`http://localhost/app/auction/products/${id}/photo`), ctx(id));
const remove = (id: string = ID) => DELETE(new Request(`http://localhost/app/auction/products/${id}/photo`, { method: "DELETE" }), ctx(id));

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
  state.requireActor.mockResolvedValue(actor(["maker"]));
});

describe("POST /app/auction/products/[id]/photo", () => {
  it("without a session is 401 and reads no body", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    const request = upload({ name: "a.jpg", bytes: JPEG });
    const formData = vi.spyOn(request, "formData");
    const response = await POST(request, ctx(ID));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    expect(formData).not.toHaveBeenCalled();
  });

  it("a role that cannot record transactions is 403 before the body is read", async () => {
    state.requireActor.mockResolvedValue(actor(["checker"]));
    const request = upload({ name: "a.jpg", bytes: JPEG });
    const formData = vi.spyOn(request, "formData");
    expect((await POST(request, ctx(ID))).status).toBe(403);
    expect(formData).not.toHaveBeenCalled();
    expect(state.setPhoto).not.toHaveBeenCalled();
  });

  it("a declared size over the limit is 413 without reading the body", async () => {
    const request = upload({ name: "a.jpg", bytes: JPEG }, { "content-length": String(MAX_DOCUMENT_BYTES + 1024 * 1024) });
    const formData = vi.spyOn(request, "formData");
    expect((await POST(request, ctx(ID))).status).toBe(413);
    expect(formData).not.toHaveBeenCalled();
  });

  it("a malformed id or a missing file is 400", async () => {
    expect((await POST(upload({ name: "a.jpg", bytes: JPEG }), ctx("nope"))).status).toBe(400);
    expect((await POST(upload(null), ctx(ID))).status).toBe(400);
    expect(state.setPhoto).not.toHaveBeenCalled();
  });

  it("saves the photo for the product and returns its version", async () => {
    const maker = actor(["maker"]);
    state.requireActor.mockResolvedValue(maker);
    state.setPhoto.mockResolvedValue({ version: "v-1" });
    const response = await POST(upload({ name: "a.jpg", bytes: JPEG }), ctx(ID));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, photoVersion: "v-1" });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const [, by, id, file] = state.setPhoto.mock.calls[0] as [unknown, Actor, string, { bytes: Uint8Array }];
    expect(by).toBe(maker);
    expect(id).toBe(ID);
    expect(Array.from(file.bytes)).toEqual(Array.from(JPEG));
  });

  it("explains a rejected file type in terms of photos", async () => {
    state.setPhoto.mockRejectedValue(new DocumentError("INVALID_TYPE", "Only JPEG, PNG and PDF files are accepted"));
    const response = await POST(upload({ name: "a.pdf", bytes: JPEG }), ctx(ID));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { message: string };
    expect(body.message).toContain("JPEG");
    expect(body.message).toContain("PNG");
    expect(body.message).not.toContain("PDF");
  });

  it("an oversized file found while saving is 413", async () => {
    state.setPhoto.mockRejectedValue(new DocumentError("TOO_LARGE", "The file is larger than 10 MB"));
    expect((await POST(upload({ name: "a.jpg", bytes: JPEG }), ctx(ID))).status).toBe(413);
  });

  it("an unknown product is 404", async () => {
    state.setPhoto.mockRejectedValue(new AuctionError("NOT_FOUND", "Product not found"));
    expect((await POST(upload({ name: "a.jpg", bytes: JPEG }), ctx(ID))).status).toBe(404);
  });
});

describe("DELETE /app/auction/products/[id]/photo", () => {
  it("without a session is 401, and a non-maker is 403", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    expect((await remove()).status).toBe(401);
    state.requireActor.mockResolvedValue(actor(["checker"]));
    expect((await remove()).status).toBe(403);
    expect(state.removePhoto).not.toHaveBeenCalled();
  });

  it("removes the photo of the product", async () => {
    state.removePhoto.mockResolvedValue(undefined);
    const response = await remove();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(state.removePhoto.mock.calls[0]?.[2]).toBe(ID);
  });

  it("a malformed id is 400 and an unknown product is 404", async () => {
    expect((await remove("nope")).status).toBe(400);
    state.removePhoto.mockRejectedValue(new AuctionError("NOT_FOUND", "Product not found"));
    expect((await remove()).status).toBe(404);
  });
});

describe("GET /app/auction/products/[id]/photo", () => {
  it("without a session is 401", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    expect((await get()).status).toBe(401);
    expect(state.openPhoto).not.toHaveBeenCalled();
  });

  it("serves the image with its type for someone who may see products", async () => {
    state.openPhoto.mockResolvedValue({ mime: "image/jpeg", bytes: JPEG });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cache-Control")).toContain("private");
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(Array.from(JPEG));
  });

  it("is 404 for a malformed id, a missing photo, or a role that may not see products", async () => {
    expect((await get("nope")).status).toBe(404);
    state.openPhoto.mockRejectedValue(new AuctionError("NOT_FOUND", "Product not found"));
    expect((await get()).status).toBe(404);
    state.openPhoto.mockRejectedValue(new AuctionError("FORBIDDEN", "No access"));
    expect((await get()).status).toBe(404);
    state.openPhoto.mockRejectedValue(new DocumentError("NOT_FOUND", "The stored file is missing"));
    expect((await get()).status).toBe(404);
  });
});
