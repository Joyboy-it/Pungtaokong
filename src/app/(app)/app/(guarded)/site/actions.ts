"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { revalidateSite } from "@/app/site-cache";
import { IdentityError, can } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { CONTENT_KINDS, SETTING_KEYS, siteContent } from "@/modules/site-content";
import { INVALID_INPUT, runSettingsAction } from "../settings/run-action";
import type { ActionResult } from "../settings/run-action";
import { identityErrorMessage } from "../settings/users/labels";
import { siteContentErrorMessage } from "./messages";

const kindSchema = z.enum(CONTENT_KINDS);
const settingKeySchema = z.enum(SETTING_KEYS);
const valuesSchema = z.record(z.string().max(100), z.string().max(20000));
const idSchema = z.uuid();

export type SaveResult = ActionResult & { id?: string };

/** ทุกคำสั่งตรวจสิทธิ์ในโมดูลอีกชั้น (ตัวกลางตรวจสิทธิ์เบื้องต้นก่อนเปิด transaction) แล้วสั่งให้หน้าเว็บสาธารณะอ่านข้อมูลใหม่ */
async function run(
  permission: "content.manage" | "content.publish",
  work: Parameters<typeof runSettingsAction>[1],
): Promise<ActionResult> {
  const result = await runSettingsAction(permission, work, siteContentErrorMessage);
  if (result.ok) revalidateSite();
  return result;
}

/** สร้าง (ไม่ส่ง id) หรือแก้เนื้อหา แก้แล้วรายการกลับเป็นฉบับร่างเสมอ */
export async function saveItemAction(input: {
  kind: string;
  id?: string;
  values: Record<string, string>;
}): Promise<SaveResult> {
  const kind = kindSchema.safeParse(input.kind);
  const values = valuesSchema.safeParse(input.values);
  const id = input.id === undefined ? undefined : idSchema.safeParse(input.id);
  if (!kind.success || !values.success || (id && !id.success)) return INVALID_INPUT;

  let savedId = id?.data;
  const result = await run("content.manage", async (tx, actor) => {
    if (savedId) await siteContent.updateItem(tx, actor, kind.data, savedId, values.data);
    else savedId = (await siteContent.createItem(tx, actor, kind.data, values.data)).id;
  });
  return result.ok ? { ok: true, id: savedId } : result;
}

export async function publishItemAction(input: { kind: string; id: string }): Promise<ActionResult> {
  const kind = kindSchema.safeParse(input.kind);
  const id = idSchema.safeParse(input.id);
  if (!kind.success || !id.success) return INVALID_INPUT;
  return run("content.publish", (tx, actor) => siteContent.publishItem(tx, actor, kind.data, id.data));
}

export async function archiveItemAction(input: { kind: string; id: string }): Promise<ActionResult> {
  const kind = kindSchema.safeParse(input.kind);
  const id = idSchema.safeParse(input.id);
  if (!kind.success || !id.success) return INVALID_INPUT;
  return run("content.publish", (tx, actor) => siteContent.archiveItem(tx, actor, kind.data, id.data));
}

/** ทิ้งฉบับแก้ไขของรายการที่แสดงอยู่ กลับไปใช้ฉบับที่แสดงอยู่ */
export async function discardItemDraftAction(input: { kind: string; id: string }): Promise<ActionResult> {
  const kind = kindSchema.safeParse(input.kind);
  const id = idSchema.safeParse(input.id);
  if (!kind.success || !id.success) return INVALID_INPUT;
  return run("content.manage", (tx, actor) => siteContent.discardItemDraft(tx, actor, kind.data, id.data));
}

export type CleanupBooksResult = { ok: true; purged: number; skipped: number } | { ok: false; message: string };

/** ล้างงานอัปโหลดหนังสือที่ค้างตามนโยบายเก็บรักษา (ADR 0015) ทำงานผ่านโมดูลที่ตรวจสิทธิ์และลง audit เอง */
export async function cleanupBookUploadsAction(): Promise<CleanupBooksResult> {
  try {
    const actor = await requireActor(await headers());
    if (!can(actor, "content.manage")) return { ok: false, message: identityErrorMessage("FORBIDDEN") };
    const result = await siteContent.cleanupBookUploads(actor);
    return { ok: true, purged: result.purged.length, skipped: result.skipped.length };
  } catch (error) {
    if (error instanceof IdentityError) return { ok: false, message: identityErrorMessage(error.code) };
    const known = siteContentErrorMessage(error);
    if (known) return { ok: false, message: known };
    console.error("cleanup book uploads failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, message: "ล้างงานค้างไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
}

export async function saveSettingAction(input: { key: string; values: Record<string, string> }): Promise<ActionResult> {
  const key = settingKeySchema.safeParse(input.key);
  const values = valuesSchema.safeParse(input.values);
  if (!key.success || !values.success) return INVALID_INPUT;
  return run("content.manage", (tx, actor) => siteContent.saveSettingDraft(tx, actor, key.data, values.data));
}

export async function publishSettingAction(input: { key: string }): Promise<ActionResult> {
  const key = settingKeySchema.safeParse(input.key);
  if (!key.success) return INVALID_INPUT;
  return run("content.publish", (tx, actor) => siteContent.publishSetting(tx, actor, key.data));
}

export async function saveAboutAction(input: unknown): Promise<ActionResult> {
  return run("content.manage", (tx, actor) => siteContent.saveAboutDraft(tx, actor, input));
}

export async function publishAboutAction(): Promise<ActionResult> {
  return run("content.publish", (tx, actor) => siteContent.publishSetting(tx, actor, "about"));
}

export async function discardAboutDraftAction(): Promise<ActionResult> {
  return run("content.manage", (tx, actor) => siteContent.discardSettingDraft(tx, actor, "about"));
}
