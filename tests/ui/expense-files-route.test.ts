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

import { POST } from "@/app/(app)/app/(guarded)/expenses/[id]/files/route";
import { prisma } from "@/lib/db";
import { MAX_DOCUMENT_BYTES } from "@/modules/documents";
import { expenses } from "@/modules/expenses";
import { IdentityError } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { checker, draftExpense, maker, pdf, tempDocumentStorage, world } from "../helpers/expenses";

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

function upload(id: string, file: { name: string; bytes: Uint8Array; type?: string } | null, o: { kind?: string; headers?: Record<string, string> } = {}) {
  const form = new FormData();
  if (o.kind !== "") form.set("kind", o.kind ?? "receipt");
  if (file) form.set("file", new File([file.bytes as BlobPart], file.name, { type: file.type ?? "application/pdf" }));
  return new Request(`http://localhost/app/expenses/${id}/files`, { method: "POST", body: form, headers: o.headers });
}

describe("POST /app/expenses/[id]/files", () => {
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

  it("an actor who still owes 2FA is 403", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("TWO_FACTOR_REQUIRED", "2FA required"));
    expect((await POST(upload(ID, { name: "a.pdf", bytes: pdf() }), ctx(ID))).status).toBe(403);
  });

  it("a role that can neither draft nor post is 403 before the body is read", async () => {
    state.requireActor.mockResolvedValue(checker());
    const request = upload(ID, { name: "a.pdf", bytes: pdf() });
    const formData = vi.spyOn(request, "formData");
    expect((await POST(request, ctx(ID))).status).toBe(403);
    expect(formData).not.toHaveBeenCalled();
  });

  it("a declared size over the limit is 413 without reading the body", async () => {
    state.requireActor.mockResolvedValue(maker());
    const request = upload(ID, { name: "a.pdf", bytes: pdf() }, { headers: { "content-length": String(MAX_DOCUMENT_BYTES + 1024 * 1024) } });
    const formData = vi.spyOn(request, "formData");
    const response = await POST(request, ctx(ID));
    expect(response.status).toBe(413);
    expect((await response.json()).message).toContain("10 MB");
    expect(formData).not.toHaveBeenCalled();
  });

  it("a body that lies about its size is still 413 once the file is read", async () => {
    state.requireActor.mockResolvedValue(maker());
    const big = new Uint8Array(MAX_DOCUMENT_BYTES + 1);
    big.set(pdf());
    const response = await POST(upload(ID, { name: "big.pdf", bytes: big }), ctx(ID));
    expect(response.status).toBe(413);
  });

  it("a malformed id, kind or missing file is 400", async () => {
    state.requireActor.mockResolvedValue(maker());
    expect((await POST(upload("nope", { name: "a.pdf", bytes: pdf() }), ctx("nope"))).status).toBe(400);
    expect((await POST(upload(ID, { name: "a.pdf", bytes: pdf() }, { kind: "selfie" }), ctx(ID))).status).toBe(400);
    expect((await POST(upload(ID, { name: "a.pdf", bytes: pdf() }, { kind: "" }), ctx(ID))).status).toBe(400);
    expect((await POST(upload(ID, null), ctx(ID))).status).toBe(400);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("the owner attaches a file: 200 with the documentId, and it shows on the expense", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, me, w, { withFile: false });
      const response = await POST(upload(id, { name: "ใบเสร็จ.pdf", bytes: pdf() }), ctx(id));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      const body = (await response.json()) as { ok: true; documentId: string };
      expect(body.ok).toBe(true);
      const files = (await expenses.get(tx, me, id)).files;
      expect(files.map((f) => f.id)).toEqual([body.documentId]);
      expect(files[0]).toMatchObject({ fileName: "ใบเสร็จ.pdf", kind: "receipt" });
    });
  });

  it("another maker is 403 and nothing is attached", async () => {
    const owner = maker();
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, owner, w, { withFile: false });
      state.requireActor.mockResolvedValue(maker());
      const response = await POST(upload(id, { name: "a.pdf", bytes: pdf() }), ctx(id));
      expect(response.status).toBe(403);
      expect((await expenses.get(tx, owner, id)).files).toHaveLength(0);
    });
  });

  it("a spoofed type (.jpg name, text content) is 400 with a Thai message", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, me, w, { withFile: false });
      const fake = new TextEncoder().encode("this is not an image");
      const response = await POST(upload(id, { name: "รูป.jpg", bytes: fake, type: "image/jpeg" }), ctx(id));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, message: "รับเฉพาะไฟล์ JPEG, PNG และ PDF กรุณาเลือกไฟล์ใหม่" });
      expect((await expenses.get(tx, me, id)).files).toHaveLength(0);
    });
  });

  it("a submitted expense refuses new files with 400", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, me, w);
      await expenses.act(tx, me, id, "submit");
      const response = await POST(upload(id, { name: "late.pdf", bytes: pdf() }), ctx(id));
      expect(response.status).toBe(400);
      expect((await response.json()).message).toBe("แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง");
    });
  });
});
