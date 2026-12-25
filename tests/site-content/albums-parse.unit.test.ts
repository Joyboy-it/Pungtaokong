import { describe, expect, it } from "vitest";
import {
  ALBUM_ITEM_LIMIT,
  countAlbumMedia,
  extractAlbumMediaIds,
  parseAlbumItemsJson,
} from "@/modules/site-content/albums";
import { parseContent } from "@/modules/site-content/internal/parse";

const M1 = "11111111-1111-4111-8111-111111111111";
const M2 = "22222222-2222-4222-8222-222222222222";
const M3 = "33333333-3333-4333-8333-333333333333";

describe("album items parsing and content validation", () => {
  it("parses mixed photos and YouTube videos, normalizes cover, and collects mediaIds", () => {
    const rawItems = JSON.stringify([
      { id: "i1", kind: "image", mediaId: M1, caption: "ภาพเปิดงาน", alt: "พิธีเปิด", featured: true },
      {
        id: "v1",
        kind: "video",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        posterMediaId: M2,
        caption: "คลิปสรุปงาน",
        duration: "02:30",
        featured: false,
      },
    ]);

    const parsed = parseContent("albums", {
      title: "งานบุญประจำปี 2569",
      eventDate: "2026-11-01",
      category: "งานบุญประจำปี",
      location: "ศาลเจ้าปึงเถ่ากง",
      summary: "บรรยากาศงานบุญ",
      body: "รายละเอียดกิจกรรม",
      featured: "true",
      coverMediaId: "",
      items: rawItems,
      sortOrder: "1",
    });

    expect(parsed.coverMediaId).toBe(M1);
    expect(parsed.mediaIds).toEqual([M1, M2]);
    expect(parsed.featured).toBe(true);
    const items = parsed.items as ReturnType<typeof parseAlbumItemsJson>;
    expect(countAlbumMedia(items)).toEqual({ photoCount: 1, videoCount: 1 });
    expect(items[1]).toMatchObject({
      kind: "video",
      youtubeId: "dQw4w9WgXcQ",
      youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      posterMediaId: M2,
      duration: "02:30",
    });
  });

  it("rejects invalid YouTube links, invalid durations, and covers outside the album", () => {
    expect(() =>
      parseAlbumItemsJson(JSON.stringify([{ id: "v1", kind: "video", youtubeUrl: "https://vimeo.com/12345" }])),
    ).toThrow(/YouTube/);

    expect(() =>
      parseAlbumItemsJson(
        JSON.stringify([{ id: "v1", kind: "video", youtubeUrl: "https://youtu.be/dQw4w9WgXcQ", duration: "2 นาที" }]),
      ),
    ).toThrow(/นาที:วินาที/);

    expect(() =>
      parseContent("albums", {
        title: "งานบุญ",
        eventDate: "2026-11-01",
        coverMediaId: M3,
        items: JSON.stringify([{ id: "i1", kind: "image", mediaId: M1 }]),
      }),
    ).toThrow(/ภาพปกอัลบั้มต้องเป็นภาพหรือภาพปกวิดีโอที่อยู่ในอัลบั้มนี้/);
  });

  it("enforces ALBUM_ITEM_LIMIT and deduplicates extracted mediaIds", () => {
    const tooMany = Array.from({ length: ALBUM_ITEM_LIMIT + 1 }, (_, i) => ({
      id: `item-${i}`,
      kind: "image",
      mediaId: M1,
    }));
    expect(ALBUM_ITEM_LIMIT).toBe(100);
    expect(() => parseAlbumItemsJson(JSON.stringify(tooMany))).toThrow(/ไม่เกิน 100 รายการ/);

    const items = parseAlbumItemsJson(
      JSON.stringify([
        { id: "a", kind: "image", mediaId: M1 },
        { id: "b", kind: "image", mediaId: M1 },
        { id: "c", kind: "video", youtubeUrl: "https://youtu.be/dQw4w9WgXcQ", posterMediaId: M2 },
      ]),
    );
    expect(extractAlbumMediaIds(M1, items)).toEqual([M1, M2]);
  });
});
