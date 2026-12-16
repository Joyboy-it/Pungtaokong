import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_DOCUMENT_BYTES, images } from "@/modules/documents";

let dir = "";

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pungtaokong-img-"));
  process.env.DOCUMENT_STORAGE_DIR = dir;
});

afterAll(async () => {
  delete process.env.DOCUMENT_STORAGE_DIR;
  await rm(dir, { recursive: true, force: true });
});

const jpeg = (extra = 0) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(extra).fill(7)]);
const png = () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const pdf = () => new TextEncoder().encode("%PDF-1.4\nbody");

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "DocumentError", code });
}

describe("images", () => {
  it("stores a JPEG and a PNG by their content and reads the same bytes back", async () => {
    const first = await images.store(jpeg(5));
    expect(first.mime).toBe("image/jpeg");
    expect(first.key).toMatch(/^[0-9a-f]{2}\/[0-9a-f-]{36}$/);
    expect(Array.from(await images.read(first.key))).toEqual(Array.from(jpeg(5)));

    const second = await images.store(png());
    expect(second.mime).toBe("image/png");
    expect(second.key).not.toBe(first.key);
    expect(Array.from(await images.read(second.key))).toEqual(Array.from(png()));
  });

  it("rejects a PDF, plain text and an empty file before anything is written", async () => {
    const before = await readdir(dir);
    await expectCode(images.store(pdf()), "INVALID_TYPE");
    await expectCode(images.store(new TextEncoder().encode("not an image")), "INVALID_TYPE");
    await expectCode(images.store(new Uint8Array()), "EMPTY");
    expect(await readdir(dir)).toEqual(before);
  });

  it("rejects a file over the 10 MB limit", async () => {
    await expectCode(images.store(jpeg(MAX_DOCUMENT_BYTES)), "TOO_LARGE");
  });

  it("reports a missing file as not found and refuses keys outside the storage folder", async () => {
    await expectCode(images.read("ab/00000000-0000-4000-8000-000000000000"), "NOT_FOUND");
    await expectCode(images.read("../escape"), "NOT_FOUND");
  });

  it("serves a display copy at most 480 pixels on the long edge and does not enlarge a small one", async () => {
    const big = new Uint8Array(
      await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#cc0000" } }).jpeg().toBuffer(),
    );
    const stored = await images.store(big);
    expect(Array.from(await images.read(stored.key))).toEqual(Array.from(big));

    const display = await images.readDisplay(stored.key);
    expect(display.mime).toBe("image/jpeg");
    const meta = await sharp(display.bytes).metadata();
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(320);
    expect(display.bytes.byteLength).toBeLessThan(big.byteLength);

    const small = new Uint8Array(
      await sharp({ create: { width: 200, height: 100, channels: 3, background: "#0066cc" } }).jpeg().toBuffer(),
    );
    const storedSmall = await images.store(small);
    const smallDisplay = await images.readDisplay(storedSmall.key);
    const smallMeta = await sharp(smallDisplay.bytes).metadata();
    expect(smallMeta.width).toBe(200);
    expect(smallMeta.height).toBe(100);

    const png = new Uint8Array(
      await sharp({ create: { width: 900, height: 600, channels: 4, background: { r: 0, g: 128, b: 0, alpha: 0.5 } } }).png().toBuffer(),
    );
    const storedPng = await images.store(png);
    const pngDisplay = await images.readDisplay(storedPng.key);
    expect(pngDisplay.mime).toBe("image/jpeg");
    const pngMeta = await sharp(pngDisplay.bytes).metadata();
    expect(pngMeta.width).toBe(480);
    expect(pngMeta.height).toBe(320);
    expect(Array.from(await images.read(storedPng.key))).toEqual(Array.from(png));
  });

  it("asks for the storage folder to be configured", async () => {
    const saved = process.env.DOCUMENT_STORAGE_DIR;
    delete process.env.DOCUMENT_STORAGE_DIR;
    try {
      await expectCode(images.store(jpeg()), "STORAGE_NOT_CONFIGURED");
    } finally {
      process.env.DOCUMENT_STORAGE_DIR = saved;
    }
  });
});
