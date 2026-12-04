/**
 * ใส่ข้อมูลและรูปตัวอย่างสมมติของเว็บไซต์ลงฐานข้อมูล รัน: npm run site:seed-sample
 * - ผ่านฟังก์ชันของโมดูล site-content เหมือนที่หน้า /app/site ใช้ (ตรวจสิทธิ์ ลง audit ครบ)
 * - ผู้เขียนคือบัญชี test ผู้เผยแพร่คือบัญชี qaadmin (คนละคนตามกติกาเผยแพร่สองคน)
 * - รันซ้ำได้: ข้ามรายการที่มีอยู่แล้ว และไม่แตะค่าตั้งที่เคยเผยแพร่แล้ว
 * อ่านรายละเอียดใน README.md
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma, withTransaction } from "../../src/lib/db";
import { loadEnvFile } from "../../src/lib/env";
import { assignRoles, can, resolveActor } from "../../src/modules/identity";
import type { Actor, Role } from "../../src/modules/identity";
import { SETTING_KEYS, siteContent } from "../../src/modules/site-content";
import type { SettingKey } from "../../src/modules/site-content";
import { CONTENT, SAMPLE_KINDS, SETTINGS, imageFiles, resolveImages } from "./data";
import type { Item, SampleKind as ContentKind, Values } from "./data";

const AUTHOR_USERNAME = "test";
const PUBLISHER_USERNAME = "qaadmin";
const IMAGE_DIR = path.join(__dirname, "images");

async function userId(username: string): Promise<string> {
  const user = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (!user) throw new Error(`ไม่พบบัญชี ${username} (ต้องสร้างบัญชีนี้ก่อน)`);
  return user.id;
}

/** เนื้อหาชิ้นนี้มีอยู่แล้วหรือยัง (เทียบด้วยช่องหลักของแต่ละประเภท) */
async function exists(kind: ContentKind, values: Values): Promise<boolean> {
  switch (kind) {
    case "projects":
      return (await prisma.siteProject.findFirst({ where: { title: values.title }, select: { id: true } })) !== null;
    case "news":
      return (await prisma.siteNews.findFirst({ where: { title: values.title }, select: { id: true } })) !== null;
    case "testimonials":
      return (await prisma.siteTestimonial.findFirst({ where: { quote: values.quote }, select: { id: true } })) !== null;
    case "sponsors":
      return (await prisma.siteSponsor.findFirst({ where: { name: values.name }, select: { id: true } })) !== null;
  }
}

async function settingPublished(key: SettingKey): Promise<boolean> {
  const row = await prisma.siteSetting.findUnique({ where: { key }, select: { publishedBy: true } });
  return row?.publishedBy != null;
}

async function main() {
  loadEnvFile(".env.local");
  if (!process.env.SITE_MEDIA_DIR?.trim()) {
    throw new Error(
      "ยังไม่ได้ตั้ง SITE_MEDIA_DIR (โฟลเดอร์เก็บรูปของเว็บไซต์ ต้องเขียนได้) ตั้งในไฟล์ .env.local แล้วรันใหม่ ดูตัวอย่างใน .env.example",
    );
  }

  const authorId = await userId(AUTHOR_USERNAME);
  const publisherId = await userId(PUBLISHER_USERNAME);

  // ให้ผู้เผยแพร่มีสิทธิ์ content.publish (ให้โดยผู้ดูแลระบบคนละคนกับผู้รับ ผ่าน assignRoles ที่ลง audit)
  await withTransaction(async (tx) => {
    const publisher = await resolveActor(tx, publisherId);
    if (can(publisher, "content.publish")) return;
    const by = await resolveActor(tx, authorId);
    const rows = await tx.userRole.findMany({ where: { userId: publisherId } });
    const roles = rows.map((r) => ({ role: r.role as Role, ...(r.approverTier != null ? { approverTier: r.approverTier } : {}) }));
    roles.push({ role: "content_publisher" });
    await assignRoles(tx, by, publisherId, roles, "เพิ่มสิทธิ์ผู้เผยแพร่เนื้อหาเว็บให้บัญชีทดสอบ สำหรับสคริปต์ข้อมูลตัวอย่าง");
    console.log(`ให้สิทธิ์ผู้เผยแพร่เนื้อหาเว็บแก่ ${PUBLISHER_USERNAME}`);
  });

  const pendingItems: { kind: ContentKind; item: Item }[] = [];
  for (const kind of SAMPLE_KINDS) {
    for (const item of CONTENT[kind]) {
      if (await exists(kind, item.values)) console.log(`ข้าม (มีแล้ว) ${kind}: ${item.label}`);
      else pendingItems.push({ kind, item });
    }
  }
  const pendingSettings: SettingKey[] = [];
  for (const key of SETTING_KEYS) {
    if (await settingPublished(key)) console.log(`ข้าม (เผยแพร่แล้ว ไม่แตะ) ค่าตั้ง ${key}`);
    else pendingSettings.push(key);
  }
  if (pendingItems.length === 0 && pendingSettings.length === 0) {
    console.log("ไม่มีอะไรต้องเพิ่ม");
    return;
  }

  // รูปที่ต้องใช้เฉพาะของรายการที่จะเพิ่ม
  const needed = new Set<string>();
  for (const { item } of pendingItems) for (const [k, v] of Object.entries(item.values)) if (k.endsWith("MediaId") && v.startsWith("@")) needed.add(v.slice(1));
  for (const key of pendingSettings) for (const [k, v] of Object.entries(SETTINGS[key])) if (k.endsWith("MediaId") && v.startsWith("@")) needed.add(v.slice(1));
  const known = new Set(imageFiles());
  for (const file of needed) if (!known.has(file)) throw new Error(`รูป ${file} ไม่อยู่ในข้อมูลตัวอย่าง`);

  await withTransaction(async (tx) => {
    const author: Actor = await resolveActor(tx, authorId);
    const publisher: Actor = await resolveActor(tx, publisherId);

    const ids: Record<string, string> = {};
    for (const file of needed) {
      const bytes = new Uint8Array(await readFile(path.join(IMAGE_DIR, file)));
      ids[file] = (await siteContent.uploadMedia(tx, author, { name: file, bytes })).id;
    }

    const created: { kind: ContentKind; id: string }[] = [];
    for (const { kind, item } of pendingItems) {
      const { id } = await siteContent.createItem(tx, author, kind, resolveImages(item.values, ids));
      created.push({ kind, id });
    }
    for (const key of pendingSettings) {
      await siteContent.saveSettingDraft(tx, author, key, resolveImages(SETTINGS[key], ids));
    }

    for (const { kind, id } of created) await siteContent.publishItem(tx, publisher, kind, id);
    for (const key of pendingSettings) await siteContent.publishSetting(tx, publisher, key);

    console.log(`เพิ่มรูป ${needed.size} รูป เนื้อหา ${created.length} รายการ ค่าตั้ง ${pendingSettings.length} การ์ด และเผยแพร่แล้ว`);
  });
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
