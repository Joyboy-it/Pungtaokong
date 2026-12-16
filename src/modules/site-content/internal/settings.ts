import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { SETTING_KEYS } from "../kinds";
import type { SettingKey } from "../kinds";
import { coerceLegacyAbout, emptyAboutSetting, extractAboutMediaIds, parseAboutSetting } from "../about";
import type { AboutSetting } from "../about";
import { SiteContentError } from "./errors";
import { parseSetting, readStoredSetting, settingToForm } from "./parse";
import type { FormValues, SettingValues } from "./parse";

function requireView(actor: Actor): void {
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) {
    throw new SiteContentError("FORBIDDEN", "Missing content permission");
  }
}

export type SettingCard = {
  key: SettingKey;
  values: FormValues;
  /** มีฉบับร่างรอเผยแพร่ */
  hasDraft: boolean;
  /** เคยเผยแพร่แล้ว (มีฉบับที่แสดงอยู่) */
  hasPublished: boolean;
  authorId: string | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
};

function toCard(key: SettingKey, row: Awaited<ReturnType<typeof prisma.siteSetting.findUnique>>): SettingCard {
  if (!row) {
    return { key, values: settingToForm(key, null), hasDraft: false, hasPublished: false, authorId: null, publishedAt: null, updatedAt: null };
  }
  return {
    key,
    values: settingToForm(key, row.draft ?? row.value),
    hasDraft: row.draft !== null,
    hasPublished: row.value !== null,
    authorId: row.authorId,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

export async function getSettingCard(tx: Tx, actor: Actor, key: SettingKey): Promise<SettingCard> {
  requireView(actor);
  return toCard(key, await tx.siteSetting.findUnique({ where: { key } }));
}

export async function listSettingCards(tx: Tx, actor: Actor): Promise<SettingCard[]> {
  requireView(actor);
  const rows = await tx.siteSetting.findMany();
  return SETTING_KEYS.map((key) => toCard(key, rows.find((row) => row.key === key) ?? null));
}

export type AboutSettingState = {
  values: AboutSetting;
  hasDraft: boolean;
  hasPublished: boolean;
  authorId: string | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
};

/** อ่านข้อมูลหน้าเกี่ยวกับเราสำหรับหน้าจัดการหลังบ้าน /app/site/about */
export async function getAboutSettingState(tx: Tx, actor: Actor): Promise<AboutSettingState> {
  requireView(actor);
  const row = await tx.siteSetting.findUnique({ where: { key: "about" } });
  if (!row) {
    return {
      values: emptyAboutSetting(),
      hasDraft: false,
      hasPublished: false,
      authorId: null,
      publishedAt: null,
      updatedAt: null,
    };
  }
  return {
    values: coerceLegacyAbout(row.draft ?? row.value) ?? emptyAboutSetting(),
    hasDraft: row.draft !== null,
    hasPublished: row.value !== null,
    authorId: row.authorId,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

async function verifyMediaIds(tx: Tx, imageIds: (string | null | undefined)[]): Promise<void> {
  for (const imageId of imageIds) {
    if (imageId && !(await tx.siteMedia.findUnique({ where: { id: imageId }, select: { id: true } }))) {
      throw new SiteContentError("INVALID_INPUT", "ไม่พบภาพที่เลือก กรุณาอัปโหลดภาพใหม่");
    }
  }
}

/** บันทึกฉบับร่างของหน้าเกี่ยวกับเรา (ข้อมูลแบบมีโครงสร้างครบ 5 ส่วน) */
export async function saveAboutDraft(tx: Tx, actor: Actor, input: unknown): Promise<void> {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
  const parsed = parseAboutSetting(input);
  await verifyMediaIds(tx, extractAboutMediaIds(parsed));
  const draft = parsed as unknown as Prisma.InputJsonValue;
  const before = await tx.siteSetting.findUnique({ where: { key: "about" } });
  const row = await tx.siteSetting.upsert({
    where: { key: "about" },
    create: { key: "about", draft, authorId: actor.id },
    update: { draft, authorId: actor.id, updatedAt: new Date() },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: "site_setting",
    entityId: row.id,
    action: "save_draft",
    before: before ? { key: "about", hasDraft: before.draft !== null } : undefined,
    after: { key: "about", draft },
  });
}

/** ทิ้งฉบับร่างของค่าตั้งที่มีฉบับแสดงอยู่แล้ว กลับไปใช้ฉบับที่แสดงอยู่ */
export async function discardSettingDraft(tx: Tx, actor: Actor, key: SettingKey): Promise<void> {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
  const row = await tx.siteSetting.findUnique({ where: { key } });
  if (!row || row.draft === null || row.value === null) {
    throw new SiteContentError("INVALID_STATE", "There is no draft to discard");
  }
  await tx.siteSetting.update({
    where: { key },
    data: { draft: Prisma.DbNull, updatedAt: new Date() },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: "site_setting",
    entityId: row.id,
    action: "discard_draft",
    before: { key, draft: row.draft, authorId: row.authorId },
    after: { key, hasDraft: false },
  });
}

/** บันทึกฉบับร่างของค่าตั้ง ยังไม่แสดงบนเว็บจนกว่าผู้เผยแพร่จะกดเผยแพร่ */
export async function saveSettingDraft(tx: Tx, actor: Actor, key: SettingKey, values: FormValues): Promise<void> {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
  const parsed = parseSetting(key, values);
  const imageIds =
    key === "hero"
      ? [(parsed as SettingValues["hero"]).imageMediaId]
      : key === "homeBand"
        ? [(parsed as SettingValues["homeBand"]).imageMediaId]
        : key === "identity"
          ? [(parsed as SettingValues["identity"]).logoMediaId]
          : key === "about"
            ? extractAboutMediaIds(parsed as SettingValues["about"])
            : [];
  await verifyMediaIds(tx, imageIds);
  const draft = parsed as unknown as Prisma.InputJsonValue;
  const before = await tx.siteSetting.findUnique({ where: { key } });
  const row = await tx.siteSetting.upsert({
    where: { key },
    create: { key, draft, authorId: actor.id },
    update: { draft, authorId: actor.id, updatedAt: new Date() },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: "site_setting",
    entityId: row.id,
    action: "save_draft",
    before: before ? { key, hasDraft: before.draft !== null } : undefined,
    after: { key, draft },
  });
}

/** เผยแพร่ฉบับร่างของค่าตั้ง ผู้แก้ล่าสุดเผยแพร่เองไม่ได้ */
export async function publishSetting(tx: Tx, actor: Actor, key: SettingKey): Promise<void> {
  if (!can(actor, "content.publish")) throw new SiteContentError("FORBIDDEN", "Missing permission content.publish");
  const row = await tx.siteSetting.findUnique({ where: { key } });
  if (!row || row.draft === null) throw new SiteContentError("INVALID_STATE", "There is no draft to publish");
  if (row.authorId === actor.id) {
    throw new SiteContentError("SAME_PERSON", "The person who last edited a setting cannot publish it");
  }
  await tx.siteSetting.update({
    where: { key },
    data: {
      value: row.draft as Prisma.InputJsonValue,
      draft: Prisma.DbNull,
      publishedBy: actor.id,
      publishedAt: new Date(),
      updatedAt: new Date(),
    },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: "site_setting",
    entityId: row.id,
    action: "publish",
    before: { key, value: row.value },
    after: { key, value: row.draft, authorId: row.authorId },
  });
}

/**
 * ค่าตั้งสำหรับหน้าตัวอย่างของเจ้าหน้าที่: ฉบับร่างถ้ามี ไม่เช่นนั้นฉบับที่แสดงอยู่ การ์ดที่ยังไม่เคยตั้งค่าไม่มีในผลลัพธ์
 * อ่านอย่างเดียว ไม่เขียนข้อมูลและไม่ผ่านแคช
 */
export async function getDraftSettings(tx: Tx, actor: Actor): Promise<Partial<SettingValues>> {
  requireView(actor);
  const rows = await tx.siteSetting.findMany();
  const result: Partial<SettingValues> = {};
  for (const key of SETTING_KEYS) {
    const row = rows.find((r) => r.key === key);
    const value = row ? readStoredSetting(key, row.draft ?? row.value) : null;
    if (value) (result as Record<string, unknown>)[key] = value;
  }
  return result;
}

/** ข้อมูลมูลนิธิที่เผยแพร่แล้ว สำหรับหน้านอกเว็บสาธารณะ (ใบรับเงิน/บิล) อ่านสดไม่ผ่านแคช null = ยังไม่เคยเผยแพร่ ให้ผู้เรียกใช้ค่าเริ่มต้น */
export async function getFoundationIdentity(): Promise<SettingValues["identity"] | null> {
  const row = await prisma.siteSetting.findUnique({ where: { key: "identity" }, select: { value: true } });
  return readStoredSetting("identity", row?.value);
}

/** ค่าตั้งที่เผยแพร่แล้วสำหรับหน้าเว็บสาธารณะ (ไม่ต้องล็อกอิน) ค่าที่ยังไม่เคยเผยแพร่ไม่มีในผลลัพธ์ */
export async function getPublicSettings(): Promise<Partial<SettingValues>> {
  const rows = await prisma.siteSetting.findMany({ where: { value: { not: Prisma.DbNull } } });
  const result: Partial<SettingValues> = {};
  for (const key of SETTING_KEYS) {
    const row = rows.find((r) => r.key === key);
    const value = row ? readStoredSetting(key, row.value) : null;
    if (value) (result as Record<string, unknown>)[key] = value;
  }
  return result;
}
