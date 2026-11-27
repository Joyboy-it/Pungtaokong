import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const state = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
}));

vi.mock("@/modules/identity/server", () => ({ requireActor: state.requireActor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: state.withTransaction,
}));

import { GET } from "@/app/(app)/app/(guarded)/auction/payments/[id]/proof/[docId]/route";
import { POST } from "@/app/(app)/app/(guarded)/auction/payments/[id]/proof/route";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import { MAX_DOCUMENT_BYTES } from "@/modules/documents";
import { IdentityError } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { checker, maker, pdf, tempDocumentStorage } from "../helpers/expenses";
import { auctionWorld, draftPayment, postedSale } from "../helpers/auction";

class RolledBack extends Error {}

async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        await fn(tx);
        throw new RolledBack();
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

tempDocumentStorage();
afterAll(async () => {
  await disconnect();
});
beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});

const ID = randomUUID();
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const openCtx = (id: string, docId: string) => ({ params: Promise.resolve({ id, docId }) });

function upload(id: string, file: { name: string; bytes: Uint8Array; type?: string } | null, headers?: Record<string, string>) {
  const form = new FormData();
  if (file) form.set("file", new File([file.bytes as BlobPart], file.name, { type: file.type ?? "application/pdf" }));
  return new Request(`http://localhost/app/auction/payments/${id}/proof`, { method: "POST", body: form, headers });
}

const open = (id: string, docId: string) =>
  GET(new Request(`http://localhost/app/auction/payments/${id}/proof/${docId}`), openCtx(id, docId));

/** ร่างรับโอนของโลกทดสอบ (ยังไม่มีสลิป) พร้อมผู้บันทึก */
async function draftTransfer(tx: Tx) {
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
  const w = await auctionWorld(tx);
  const saleId = await postedSale(tx, w);
  const id = await draftPayment(tx, w, saleId, { method: "transfer", withProof: false });
  return { w, id };
}

describe("POST /app/auction/payments/[id]/proof", () => {
  it("without a session is 401 and reads no body", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    const request = upload(ID, { name: "a.pdf", bytes: pdf() });
    const formData = vi.spyOn(request, "formData");
    const response = await POST(request, ctx(ID));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    expect(formData).not.toHaveBeenCalled();
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("a role that cannot record transactions is 403 before the body is read", async () => {
    state.requireActor.mockResolvedValue(checker());
    const request = upload(ID, { name: "a.pdf", bytes: pdf() });
    const formData = vi.spyOn(request, "formData");
    expect((await POST(request, ctx(ID))).status).toBe(403);
    expect(formData).not.toHaveBeenCalled();
  });

  it("a declared size over the limit is 413 without reading the body", async () => {
    await withRollback(async (tx) => {
      const { w } = await draftTransfer(tx);
      state.requireActor.mockResolvedValue(w.maker);
      const request = upload(ID, { name: "a.pdf", bytes: pdf() }, { "content-length": String(MAX_DOCUMENT_BYTES + 1024 * 1024) });
      const formData = vi.spyOn(request, "formData");
      const response = await POST(request, ctx(ID));
      expect(response.status).toBe(413);
      expect(formData).not.toHaveBeenCalled();
    });
  });

  it("a malformed id or a missing file is 400", async () => {
    await withRollback(async (tx) => {
      const { w } = await draftTransfer(tx);
      state.requireActor.mockResolvedValue(w.maker);
      expect((await POST(upload("nope", { name: "a.pdf", bytes: pdf() }), ctx("nope"))).status).toBe(400);
      expect((await POST(upload(ID, null), ctx(ID))).status).toBe(400);
    });
  });

  it("the owner attaches a slip: 200 with the documentId, and it shows on the payment", async () => {
    await withRollback(async (tx) => {
      const { w, id } = await draftTransfer(tx);
      state.requireActor.mockResolvedValue(w.maker);
      const response = await POST(upload(id, { name: "สลิป.pdf", bytes: pdf() }), ctx(id));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      const body = (await response.json()) as { ok: true; documentId: string };
      const files = (await auction.payments.get(tx, w.maker, id)).files;
      expect(files.map((f) => f.id)).toEqual([body.documentId]);
      expect(files[0]).toMatchObject({ fileName: "สลิป.pdf", kind: "payment_proof" });
    });
  });

  it("another maker is 403 and nothing is attached", async () => {
    await withRollback(async (tx) => {
      const { w, id } = await draftTransfer(tx);
      state.requireActor.mockResolvedValue(maker());
      const response = await POST(upload(id, { name: "a.pdf", bytes: pdf() }), ctx(id));
      expect(response.status).toBe(403);
      expect((await auction.payments.get(tx, w.maker, id)).files).toHaveLength(0);
    });
  });

  it("a spoofed type is 400 with a Thai message", async () => {
    await withRollback(async (tx) => {
      const { w, id } = await draftTransfer(tx);
      state.requireActor.mockResolvedValue(w.maker);
      const fake = new TextEncoder().encode("this is not an image");
      const response = await POST(upload(id, { name: "รูป.jpg", bytes: fake, type: "image/jpeg" }), ctx(id));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, message: "รับเฉพาะไฟล์ JPEG, PNG และ PDF กรุณาเลือกไฟล์ใหม่" });
    });
  });

  it("a submitted payment refuses new files with 400", async () => {
    await withRollback(async (tx) => {
      const { w, id } = await draftTransfer(tx);
      await auction.payments.attachProof(tx, w.maker, id, { name: "สลิป.pdf", bytes: pdf() });
      await auction.payments.act(tx, w.maker, id, "submit");
      state.requireActor.mockResolvedValue(w.maker);
      const response = await POST(upload(id, { name: "late.pdf", bytes: pdf() }), ctx(id));
      expect(response.status).toBe(400);
    });
  });
});

describe("GET /app/auction/payments/[id]/proof/[docId]", () => {
  it("answers 401 without a session and reads nothing", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    expect((await open(randomUUID(), randomUUID())).status).toBe(401);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("answers 404 for a malformed id without opening a transaction", async () => {
    state.requireActor.mockResolvedValue(checker());
    expect((await open("nope", randomUUID())).status).toBe(404);
    expect((await open(randomUUID(), "nope")).status).toBe(404);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("serves the slip inline with nosniff and no-store, to the owner and to a checker once submitted", async () => {
    const content = new TextEncoder().encode("%PDF-1.4\nสลิป-ทดสอบ");
    await withRollback(async (tx) => {
      const { w, id } = await draftTransfer(tx);
      const { documentId } = await auction.payments.attachProof(tx, w.maker, id, { name: "สลิป โอน.pdf", bytes: content });

      state.requireActor.mockResolvedValue(w.maker);
      const response = await open(id, documentId);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/pdf");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      const disposition = response.headers.get("Content-Disposition") ?? "";
      expect(disposition.startsWith("inline;")).toBe(true);
      expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent("สลิป โอน.pdf")}`);
      expect(/^[\x20-\x7e]*$/.test(disposition)).toBe(true);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(content);

      await auction.payments.act(tx, w.maker, id, "submit");
      state.requireActor.mockResolvedValue(checker());
      expect((await open(id, documentId)).status).toBe(200);
    });
  });

  it("answers 404 to someone who cannot see the payment, or for a file of another record", async () => {
    await withRollback(async (tx) => {
      const { w, id } = await draftTransfer(tx);
      const { documentId } = await auction.payments.attachProof(tx, w.maker, id, { name: "a.pdf", bytes: pdf() });
      const other = await draftPayment(tx, w, await postedSale(tx, w), { method: "transfer", withProof: false });

      for (const viewer of [maker(), checker()]) {
        state.requireActor.mockResolvedValue(viewer);
        const denied = await open(id, documentId);
        expect(denied.status).toBe(404);
        expect(denied.headers.get("Cache-Control")).toBe("private, no-store");
      }
      state.requireActor.mockResolvedValue(w.maker);
      expect((await open(other, documentId)).status).toBe(404);
      expect((await open(id, randomUUID())).status).toBe(404);
    });
  });
});
