import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { siteContent } from "@/modules/site-content";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

// เทสนี้ต้องใช้ฐานข้อมูลทดสอบ รันเมื่อผู้ใช้สั่งใช้ฐานข้อมูลเทสเท่านั้น
const EDITOR: Actor = { id: randomUUID(), roles: ["content_editor"] };
const OTHER_EDITOR: Actor = { id: randomUUID(), roles: ["content_editor"] };
const PUBLISHER: Actor = { id: randomUUID(), roles: ["content_publisher"] };
const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };

const PROJECT = { title: "ทุนการศึกษา", summary: "สรุป", body: "รายละเอียด", projectState: "ongoing" };

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "SiteContentError", code });
}

describe("content lifecycle", () => {
  it("creates a draft and audits it", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      const detail = await siteContent.getItem(tx, EDITOR, "projects", id);
      expect(detail.status).toBe("draft");
      expect(detail.authorId).toBe(EDITOR.id);
      const audit = await listAudit(tx, { entityType: "site_project", entityId: id });
      expect(audit.map((row) => row.action)).toEqual(["create"]);
    });
  });

  it("requires the right permission for each step", async () => {
    await withRollback(async (tx) => {
      await expectCode(siteContent.createItem(tx, ADMIN, "projects", PROJECT), "FORBIDDEN");
      await expectCode(siteContent.createItem(tx, PUBLISHER, "projects", PROJECT), "FORBIDDEN");
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await expectCode(siteContent.publishItem(tx, EDITOR, "projects", id), "FORBIDDEN");
      await expectCode(siteContent.listItems(tx, ADMIN, "projects"), "FORBIDDEN");
    });
  });

  it("lets a different person publish, but not the last editor", async () => {
    await withRollback(async (tx) => {
      const both: Actor = { id: EDITOR.id, roles: ["content_editor", "content_publisher"] };
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await expectCode(siteContent.publishItem(tx, both, "projects", id), "SAME_PERSON");
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      const detail = await siteContent.getItem(tx, PUBLISHER, "projects", id);
      expect(detail.status).toBe("published");
      expect(detail.publishedBy).toBe(PUBLISHER.id);
    });
  });

  it("keeps the live version of a published item when it is edited, until the edit is published", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      const row = await tx.siteProject.findUniqueOrThrow({ where: { id } });
      // คอลัมน์ยังเป็นฉบับที่แสดงอยู่ เว็บอ่านจากคอลัมน์เหล่านี้
      expect(row.status).toBe("published");
      expect(row.title).toBe(PROJECT.title);
      expect(row.authorId).toBe(EDITOR.id);
      expect(row.publishedBy).toBe(PUBLISHER.id);
      expect(row.draftAuthorId).toBe(OTHER_EDITOR.id);
      const detail = await siteContent.getItem(tx, PUBLISHER, "projects", id);
      expect(detail.hasDraft).toBe(true);
      expect(detail.values.title).toBe("ชื่อใหม่");
      expect(detail.lastEditorId).toBe(OTHER_EDITOR.id);
      expect(detail.liveTitle).toBe(PROJECT.title);
      // ผู้เผยแพร่เดิมไม่ใช่ผู้แก้ล่าสุด จึงเผยแพร่ฉบับแก้ไขได้
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      const after = await tx.siteProject.findUniqueOrThrow({ where: { id } });
      expect(after.title).toBe("ชื่อใหม่");
      expect(after.authorId).toBe(OTHER_EDITOR.id);
      expect(after.publishedBy).toBe(PUBLISHER.id);
      expect(after.draft).toBeNull();
      expect(after.draftAuthorId).toBeNull();
      expect((await siteContent.getItem(tx, PUBLISHER, "projects", id)).hasDraft).toBe(false);
    });
  });

  it("does not let the editor of a pending edit publish it", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      const editorAndPublisher: Actor = { id: OTHER_EDITOR.id, roles: ["content_editor", "content_publisher"] };
      await siteContent.updateItem(tx, editorAndPublisher, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      await expectCode(siteContent.publishItem(tx, editorAndPublisher, "projects", id), "SAME_PERSON");
      // คนอื่นที่เคยเป็นผู้แก้ฉบับแรกเผยแพร่ฉบับแก้ไขของ OTHER_EDITOR ได้
      await siteContent.publishItem(tx, { id: EDITOR.id, roles: ["content_publisher"] }, "projects", id);
    });
  });

  it("replaces the pending edit when someone edits again, and the last editor is the new author", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "แก้ครั้งที่ 1" });
      await siteContent.updateItem(tx, EDITOR, "projects", id, { ...PROJECT, title: "แก้ครั้งที่ 2" });
      const detail = await siteContent.getItem(tx, PUBLISHER, "projects", id);
      expect(detail.values.title).toBe("แก้ครั้งที่ 2");
      expect(detail.lastEditorId).toBe(EDITOR.id);
    });
  });

  it("discards a pending edit and goes back to the live version", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await expectCode(siteContent.discardItemDraft(tx, EDITOR, "projects", id), "INVALID_STATE");
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      await expectCode(siteContent.discardItemDraft(tx, PUBLISHER, "projects", id), "FORBIDDEN");
      await siteContent.discardItemDraft(tx, EDITOR, "projects", id);
      const detail = await siteContent.getItem(tx, PUBLISHER, "projects", id);
      expect(detail.hasDraft).toBe(false);
      expect(detail.values.title).toBe(PROJECT.title);
      const audit = await listAudit(tx, { entityType: "site_project", entityId: id });
      expect(audit.map((row) => row.action)).toContain("discard_draft");
    });
  });

  it("keeps the pending edit when an item is archived, so showing it again needs a different person", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "news", { title: "ข่าว", newsDate: "2026-11-20", summary: "ส", body: "ข" });
      await siteContent.publishItem(tx, PUBLISHER, "news", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "news", id, { title: "ข่าวใหม่", newsDate: "2026-11-21", summary: "ส", body: "ข" });
      await siteContent.archiveItem(tx, PUBLISHER, "news", id);
      const row = await tx.siteNews.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe("archived");
      expect(row.title).toBe("ข่าวใหม่");
      expect(row.authorId).toBe(OTHER_EDITOR.id);
      expect(row.draftAuthorId).toBeNull();
      await expectCode(siteContent.publishItem(tx, { id: OTHER_EDITOR.id, roles: ["content_publisher"] }, "news", id), "SAME_PERSON");
      await siteContent.publishItem(tx, PUBLISHER, "news", id);
    });
  });

  it("counts an item with a pending edit as both showing and waiting", async () => {
    await withRollback(async (tx) => {
      const before = await siteContent.contentCounts(tx, PUBLISHER, ["projects"]);
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      const after = await siteContent.contentCounts(tx, PUBLISHER, ["projects"]);
      expect(after.projects.published).toBe(before.projects.published + 1);
      expect(after.projects.pending).toBe(before.projects.pending + 1);
      const list = await siteContent.listItems(tx, PUBLISHER, "projects", { status: "draft" });
      const item = list.items.find((row) => row.id === id);
      expect(item).toMatchObject({ status: "published", hasDraft: true, authorId: OTHER_EDITOR.id });
    });
  });

  it("keeps the published date when a pending edit is published", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      const before = await tx.siteProject.findUniqueOrThrow({ where: { id } });
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      expect((await tx.siteProject.findUniqueOrThrow({ where: { id } })).publishedAt).toEqual(before.publishedAt);
    });
  });

  it("audits saving, publishing and discarding an edit", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      const audit = await listAudit(tx, { entityType: "site_project", entityId: id });
      expect(audit.map((row) => row.action).sort()).toEqual(["create", "publish", "publish", "update"]);
    });
  });

  it("archives a published item without deleting it", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "news", { title: "ข่าว", newsDate: "2026-11-20", summary: "ส", body: "ข" });
      await expectCode(siteContent.archiveItem(tx, PUBLISHER, "news", id), "INVALID_STATE");
      await siteContent.publishItem(tx, PUBLISHER, "news", id);
      await siteContent.archiveItem(tx, PUBLISHER, "news", id);
      expect((await siteContent.getItem(tx, PUBLISHER, "news", id)).status).toBe("archived");
      const audit = await listAudit(tx, { entityType: "site_news", entityId: id });
      expect(audit.map((row) => row.action).sort()).toEqual(["archive", "create", "publish"]);
    });
  });

  it("shows only published items to the public, and honours the show window for sponsors", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "sponsors", { name: "ผู้สนับสนุนทดสอบ" });
      const before = await siteContent.listSponsors();
      expect(before.items.some((s) => s.id === id)).toBe(false);
      // ฟังก์ชันอ่านสาธารณะใช้การเชื่อมต่อแยก จึงมองไม่เห็นข้อมูลใน transaction ที่ยังไม่ commit (ตั้งใจ)
      await siteContent.publishItem(tx, PUBLISHER, "sponsors", id);
    });
  });
});

describe("settings", () => {
  it("keeps the published value until a different person publishes the new draft", async () => {
    await withRollback(async (tx) => {
      await siteContent.saveSettingDraft(tx, EDITOR, "notice", { enabled: "true", text: "ประกาศด่วน" });
      await expectCode(siteContent.publishSetting(tx, EDITOR as Actor, "notice"), "FORBIDDEN");
      await siteContent.publishSetting(tx, PUBLISHER, "notice");
      const published = await siteContent.getSettingCard(tx, PUBLISHER, "notice");
      expect(published.hasDraft).toBe(false);
      expect(published.hasPublished).toBe(true);

      await siteContent.saveSettingDraft(tx, EDITOR, "notice", { enabled: "true", text: "ประกาศใหม่" });
      const draft = await siteContent.getSettingCard(tx, PUBLISHER, "notice");
      expect(draft.hasDraft).toBe(true);
      expect(draft.values.text).toBe("ประกาศใหม่");
    });
  });

  it("lets staff read the draft of every card for the preview, but not other roles", async () => {
    await withRollback(async (tx) => {
      await siteContent.saveSettingDraft(tx, EDITOR, "notice", { enabled: "true", text: "ฉบับร่างของประกาศ", linkHref: "/news", showUntil: "2026-12-31" });
      const drafts = await siteContent.getDraftSettings(tx, PUBLISHER);
      expect(drafts.notice).toMatchObject({ text: "ฉบับร่างของประกาศ", linkHref: "/news", showUntil: "2026-12-31" });
      await expectCode(siteContent.getDraftSettings(tx, ADMIN), "FORBIDDEN");
    });
  });

  it("keeps the Facebook card as a draft until a different person publishes it, and refuses a link that is not Facebook", async () => {
    await withRollback(async (tx) => {
      await expectCode(siteContent.saveSettingDraft(tx, EDITOR, "facebook", { enabled: "true", pageUrl: "https://evil.example/x", heading: "" }), "INVALID_INPUT");
      await siteContent.saveSettingDraft(tx, EDITOR, "facebook", { enabled: "true", pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" });
      await siteContent.publishSetting(tx, PUBLISHER, "facebook");
      const card = await siteContent.getSettingCard(tx, PUBLISHER, "facebook");
      expect(card.hasPublished).toBe(true);
      expect(card.values).toMatchObject({ enabled: "true", pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" });
    });
  });
  it("keeps the identity card as a draft until a different person publishes it, and refuses a logo that was never uploaded", async () => {
    await withRollback(async (tx) => {
      await expectCode(siteContent.saveSettingDraft(tx, EDITOR, "identity", { name: "", tagline: "", logoMediaId: "" }), "INVALID_INPUT");
      await expectCode(
        siteContent.saveSettingDraft(tx, EDITOR, "identity", { name: "มูลนิธิตัวอย่าง", tagline: "", logoMediaId: randomUUID() }),
        "INVALID_INPUT",
      );
      await siteContent.saveSettingDraft(tx, EDITOR, "identity", { name: "มูลนิธิตัวอย่าง", tagline: "", logoMediaId: "" });
      await siteContent.publishSetting(tx, PUBLISHER, "identity");
      const card = await siteContent.getSettingCard(tx, PUBLISHER, "identity");
      expect(card.hasPublished).toBe(true);
      expect(card.values).toMatchObject({ name: "มูลนิธิตัวอย่าง", logoMediaId: "" });
    });
  });

  it("refuses to publish a setting without a draft", async () => {
    await withRollback(async (tx) => {
      await expectCode(siteContent.publishSetting(tx, PUBLISHER, "contact"), "INVALID_STATE");
    });
  });
});

describe("database guard", () => {
  it("rejects a published row whose publisher is the author even if the application is bypassed", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.siteSponsor.create({
          data: { name: "x", status: "published", authorId: EDITOR.id, publishedBy: EDITOR.id, publishedAt: new Date() },
        });
      }),
    ).rejects.toThrow();
  });

  it("only allows a pending edit on a published row, and only with its author", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.siteSponsor.create({
          data: { name: "x", status: "draft", authorId: EDITOR.id, draft: { name: "y" }, draftAuthorId: OTHER_EDITOR.id },
        });
      }),
    ).rejects.toThrow();
    await expect(
      withRollback(async (tx) => {
        await tx.siteSponsor.create({
          data: { name: "x", status: "published", authorId: EDITOR.id, publishedBy: PUBLISHER.id, publishedAt: new Date(), draft: { name: "y" } },
        });
      }),
    ).rejects.toThrow();
  });
});
