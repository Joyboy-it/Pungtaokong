import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { SiteContentError } from "@/modules/site-content/internal/errors";
import { PUBLIC_IMAGE_EDGE, preparePublicImage } from "@/modules/site-content/internal/prepare-image";
import { sniffImage } from "@/modules/site-content/internal/sniff";

describe("preparePublicImage", () => {
  it("stores a large JPEG as WebP no wider or taller than 1600 pixels", async () => {
    const jpeg = await sharp({
      create: { width: 3200, height: 800, channels: 3, background: { r: 20, g: 80, b: 160 } },
    })
      .jpeg()
      .toBuffer();
    const prepared = await preparePublicImage(new Uint8Array(jpeg));
    expect(sniffImage(prepared.bytes)).toBe("image/webp");
    expect(prepared.mime).toBe("image/webp");
    const meta = await sharp(prepared.bytes).metadata();
    expect(meta.width).toBe(PUBLIC_IMAGE_EDGE);
    expect(meta.height).toBe(400);
    expect(prepared.bytes.byteLength).toBeLessThan(jpeg.byteLength);
  });

  it("keeps a small WebP byte for byte", async () => {
    const webp = new Uint8Array(await sharp({ create: { width: 40, height: 20, channels: 3, background: "red" } }).webp().toBuffer());
    const prepared = await preparePublicImage(webp);
    expect(prepared.bytes).toBe(webp);
    expect(prepared.mime).toBe("image/webp");
  });

  it("rejects a file that is not an image", async () => {
    await expect(preparePublicImage(new TextEncoder().encode("not-an-image"))).rejects.toMatchObject({
      name: "SiteContentError",
      code: "INVALID_TYPE",
    } satisfies Partial<SiteContentError>);
  });
});
