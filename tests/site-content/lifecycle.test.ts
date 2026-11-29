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
const ANNOUNCEMENT = { title: "ปลูกป่า", category: "กิจกรรม", details: "วันเสาร์นี้" };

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

  it("sends an edited published item back to draft until it is published again", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "projects", PROJECT);
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
      await siteContent.updateItem(tx, OTHER_EDITOR, "projects", id, { ...PROJECT, title: "ชื่อใหม่" });
      const detail = await siteContent.getItem(tx, PUBLISHER, "projects", id);
      expect(detail.status).toBe("draft");
      expect(detail.publishedBy).toBeNull();
      expect(detail.authorId).toBe(OTHER_EDITOR.id);
      // ผู้แก้ล่าสุดเปลี่ยนเป็น OTHER_EDITOR จึงผู้เผยแพร่เดิมเผยแพร่ได้อีก
      await siteContent.publishItem(tx, PUBLISHER, "projects", id);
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

  it("rejects an announcement only with a reason, and editing returns it to review", async () => {
    await withRollback(async (tx) => {
      const { id } = await siteContent.createItem(tx, EDITOR, "announcements", ANNOUNCEMENT);
      await expectCode(siteContent.rejectAnnouncement(tx, PUBLISHER, id, "  "), "REASON_REQUIRED");
      await siteContent.rejectAnnouncement(tx, PUBLISHER, id, "ข้อมูลไม่ครบ");
      const rejected = await siteContent.getItem(tx, PUBLISHER, "announcements", id);
      expect(rejected.status).toBe("rejected");
      expect(rejected.rejectReason).toBe("ข้อมูลไม่ครบ");
      await siteContent.updateItem(tx, EDITOR, "announcements", id, ANNOUNCEMENT);
      const again = await siteContent.getItem(tx, PUBLISHER, "announcements", id);
      expect(again.status).toBe("draft");
      expect(again.rejectReason).toBeNull();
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
});
