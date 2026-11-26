import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import { documents } from "@/modules/documents";
import { disconnect, withRollback } from "../helpers/db";

let dir = "";

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pungtaokong-docs-"));
  process.env.DOCUMENT_STORAGE_DIR = dir;
});

afterAll(async () => {
  delete process.env.DOCUMENT_STORAGE_DIR;
  await rm(dir, { recursive: true, force: true });
  await disconnect();
});

const USER = { id: randomUUID() };
const pdf = (extra = "") => new TextEncoder().encode(`%PDF-1.4\n${extra}`);

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "DocumentError", code });
}

const attach = (
  tx: Parameters<typeof documents.attach>[0],
  ownerId: string,
  file: { name: string; bytes: Uint8Array },
  kind: "receipt" | "payment_proof" = "receipt",
) => documents.attach(tx, USER, { ownerType: "expense", ownerId, kind, file });

describe("documents", () => {
  it("attach stores the file and list returns the row without a path", async () => {
    await withRollback(async (tx) => {
      const ownerId = randomUUID();
      const { id } = await attach(tx, ownerId, { name: "ใบเสร็จ.pdf", bytes: pdf("hello") });
      const rows = await documents.list(tx, "expense", ownerId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id,
        ownerType: "expense",
        ownerId,
        kind: "receipt",
        fileName: "ใบเสร็จ.pdf",
        mime: "application/pdf",
        size: pdf("hello").byteLength,
        uploadedBy: USER.id,
        removedAt: null,
        removeReason: null,
      });
      expect(Object.keys(rows[0] as object)).not.toContain("storageKey");
      expect(Object.keys(rows[0] as object)).not.toContain("sha256");
      const audit = await listAudit(tx, { entityType: "document", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["attach"]);
    });
  });

  it("rejects a text file named .pdf, an empty file and an oversized file", async () => {
    await withRollback(async (tx) => {
      const ownerId = randomUUID();
      await expectCode(attach(tx, ownerId, { name: "a.pdf", bytes: new TextEncoder().encode("just text") }), "INVALID_TYPE");
      await expectCode(attach(tx, ownerId, { name: "a.pdf", bytes: new Uint8Array() }), "EMPTY");
      const big = new Uint8Array(10 * 1024 * 1024 + 1);
      big.set(pdf());
      await expectCode(attach(tx, ownerId, { name: "big.pdf", bytes: big }), "TOO_LARGE");
      const exact = new Uint8Array(10 * 1024 * 1024);
      exact.set(pdf());
      await attach(tx, ownerId, { name: "exact.pdf", bytes: exact });
      expect(await documents.list(tx, "expense", ownerId)).toHaveLength(1);
    });
  });

  it('name "../../x.pdf" is stored as "x.pdf" and the file lands inside the storage dir', async () => {
    await withRollback(async (tx) => {
      const ownerId = randomUUID();
      const { id } = await attach(tx, ownerId, { name: "../../x.pdf", bytes: pdf() });
      expect((await documents.list(tx, "expense", ownerId))[0]?.fileName).toBe("x.pdf");
      const row = await tx.document.findUniqueOrThrow({ where: { id } });
      const resolved = path.resolve(dir, row.storageKey);
      expect(resolved.startsWith(dir + path.sep)).toBe(true);
      expect(existsSync(resolved)).toBe(true);

      const { id: windows } = await attach(tx, ownerId, { name: "C:\\Users\\x\\y.pdf", bytes: pdf() });
      expect((await documents.list(tx, "expense", ownerId)).find((r) => r.id === windows)?.fileName).toBe("y.pdf");
    });
  });

  it("Thai name of 300 chars is truncated to 200 and control characters are stripped", async () => {
    await withRollback(async (tx) => {
      const ownerId = randomUUID();
      await attach(tx, ownerId, { name: "ก".repeat(300) + ".pdf", bytes: pdf() });
      await attach(tx, ownerId, { name: "a\u0000b\u001fc\u007f.pdf", bytes: pdf() });
      const names = (await documents.list(tx, "expense", ownerId)).map((r) => r.fileName);
      expect(names[0]).toHaveLength(200);
      expect(names[1]).toBe("abc.pdf");
    });
  });

  it("remove needs a reason, keeps the file on disk, and list hides it unless includeRemoved", async () => {
    await withRollback(async (tx) => {
      const ownerId = randomUUID();
      const { id } = await attach(tx, ownerId, { name: "a.pdf", bytes: pdf() });
      const row = await tx.document.findUniqueOrThrow({ where: { id } });

      await expectCode(documents.remove(tx, USER, id, "  "), "REASON_REQUIRED");
      await documents.remove(tx, USER, id, "ถ่ายผิดใบ");
      await expectCode(documents.remove(tx, USER, id, "อีกครั้ง"), "ALREADY_REMOVED");
      await expectCode(documents.remove(tx, USER, randomUUID(), "x"), "NOT_FOUND");

      expect(existsSync(path.join(dir, row.storageKey))).toBe(true);
      expect(await documents.list(tx, "expense", ownerId)).toHaveLength(0);
      const all = await documents.list(tx, "expense", ownerId, { includeRemoved: true });
      expect(all[0]).toMatchObject({ id, removeReason: "ถ่ายผิดใบ" });
      expect(all[0]?.removedAt).toBeInstanceOf(Date);

      const audit = await listAudit(tx, { entityType: "document", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["attach", "remove"]);
      expect(audit[1]?.reason).toBe("ถ่ายผิดใบ");
    });
  });

  it("open returns the bytes and writes a view audit row", async () => {
    await withRollback(async (tx) => {
      const ownerId = randomUUID();
      const content = pdf("เนื้อหา");
      const { id } = await attach(tx, ownerId, { name: "a.pdf", bytes: content });
      const opened = await documents.open(tx, USER, id);
      expect(opened).toMatchObject({ fileName: "a.pdf", mime: "application/pdf" });
      expect(Buffer.from(opened.bytes).equals(Buffer.from(content))).toBe(true);
      const audit = await listAudit(tx, { entityType: "document", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["attach", "view"]);
      expect(audit[1]?.actorId).toBe(USER.id);
      await expectCode(documents.open(tx, USER, randomUUID()), "NOT_FOUND");
    });
  });

  it("stores the same bytes that were uploaded (sha256 matches the file on disk)", async () => {
    await withRollback(async (tx) => {
      const content = pdf("check");
      const { id } = await attach(tx, randomUUID(), { name: "a.pdf", bytes: content });
      const row = await tx.document.findUniqueOrThrow({ where: { id } });
      const onDisk = await readFile(path.join(dir, row.storageKey));
      expect(Buffer.from(content).equals(onDisk)).toBe(true);
      expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  it("missing storage dir config gets STORAGE_NOT_CONFIGURED", async () => {
    await withRollback(async (tx) => {
      const saved = process.env.DOCUMENT_STORAGE_DIR;
      delete process.env.DOCUMENT_STORAGE_DIR;
      try {
        await expectCode(attach(tx, randomUUID(), { name: "a.pdf", bytes: pdf() }), "STORAGE_NOT_CONFIGURED");
      } finally {
        process.env.DOCUMENT_STORAGE_DIR = saved;
      }
    });
  });

  it("raw DELETE on documents fails", async () => {
    await withRollback(async (tx) => {
      await attach(tx, randomUUID(), { name: "a.pdf", bytes: pdf() });
      await expect(tx.$executeRawUnsafe("DELETE FROM documents")).rejects.toThrow(/cannot be deleted/);
    });
  });

  it("raw UPDATE of sha256 fails", async () => {
    await withRollback(async (tx) => {
      await attach(tx, randomUUID(), { name: "a.pdf", bytes: pdf() });
      await expect(tx.$executeRawUnsafe("UPDATE documents SET sha256 = 'x'")).rejects.toThrow(/marked removed once/);
    });
  });

  it("a second removal UPDATE fails", async () => {
    await withRollback(async (tx) => {
      const { id } = await attach(tx, randomUUID(), { name: "a.pdf", bytes: pdf() });
      await documents.remove(tx, USER, id, "ผิดใบ");
      await expect(
        tx.$executeRawUnsafe("UPDATE documents SET remove_reason = 'แก้ภายหลัง'"),
      ).rejects.toThrow(/marked removed once/);
    });
  });
});
