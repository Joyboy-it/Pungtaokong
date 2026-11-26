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

import { GET } from "@/app/(app)/app/(guarded)/expenses/[id]/files/[docId]/route";
import { prisma } from "@/lib/db";
import { expenses } from "@/modules/expenses";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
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
beforeEach(() => vi.clearAllMocks());

const call = (id: string, docId: string) =>
  GET(new Request(`http://localhost/app/expenses/${id}/files/${docId}`), { params: Promise.resolve({ id, docId }) });

describe("expense file open route", () => {
  it("answers 401 without a session and reads nothing", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    const response = await call(randomUUID(), randomUUID());
    expect(response.status).toBe(401);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("answers 404 for a malformed id without opening a transaction", async () => {
    state.requireActor.mockResolvedValue(maker());
    expect((await call("nope", randomUUID())).status).toBe(404);
    expect((await call(randomUUID(), "nope")).status).toBe(404);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("serves the file inline with nosniff and no-store, and a Thai file name encoded", async () => {
    const owner = maker();
    const content = new TextEncoder().encode("%PDF-1.4\nเนื้อหา-ทดสอบ");
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, owner, w, { withFile: false });
      const { documentId } = await expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "ใบเสร็จ ร้าน.pdf", bytes: content } });

      state.requireActor.mockResolvedValue(owner);
      const response = await call(id, documentId);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/pdf");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      const disposition = response.headers.get("Content-Disposition") ?? "";
      expect(disposition.startsWith("inline;")).toBe(true);
      expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent("ใบเสร็จ ร้าน.pdf")}`);
      expect(/^[\x20-\x7e]*$/.test(disposition)).toBe(true);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(content);
    });
  });

  it("answers 404 to someone who cannot see the expense, or for a file of another record", async () => {
    const owner = maker();
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, owner, w, { withFile: false });
      const { documentId } = await expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "a.pdf", bytes: pdf() } });
      const other = await draftExpense(tx, owner, w, { withFile: false });

      for (const viewer of [maker(), checker()] satisfies Actor[]) {
        state.requireActor.mockResolvedValue(viewer);
        const denied = await call(id, documentId);
        expect(denied.status).toBe(404);
        expect(denied.headers.get("Cache-Control")).toBe("private, no-store");
      }
      state.requireActor.mockResolvedValue(owner);
      expect((await call(other, documentId)).status).toBe(404);
      expect((await call(id, randomUUID())).status).toBe(404);
    });
  });
});
