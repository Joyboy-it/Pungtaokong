import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction } from "@/modules/auction";
import { images } from "@/modules/documents";
import { maker } from "../helpers/expenses";

let dir = "";

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pungtaokong-photo-"));
  process.env.DOCUMENT_STORAGE_DIR = dir;
});

afterAll(async () => {
  delete process.env.DOCUMENT_STORAGE_DIR;
  await rm(dir, { recursive: true, force: true });
});

const txFor = (photoKey: string): Tx =>
  ({
    auctionProduct: {
      findUnique: async () => ({ photoKey, photoMime: "image/jpeg" }),
    },
  }) as unknown as Tx;

describe("product photo on screen", () => {
  it("opens the reduced display copy instead of the original file", async () => {
    const big = new Uint8Array(
      await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#cc0000" } }).jpeg().toBuffer(),
    );
    const stored = await images.store(big);
    const opened = await auction.products.openPhoto(txFor(stored.key), maker(), "11111111-1111-4111-8111-111111111111");
    const meta = await sharp(opened.bytes).metadata();
    expect(opened.mime).toBe("image/jpeg");
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(320);
    expect(opened.bytes.byteLength).toBeLessThan(big.byteLength);
  });
});
