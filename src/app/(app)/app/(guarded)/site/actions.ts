"use server";

import { z } from "zod";
import { revalidateSite } from "@/app/site-cache";
import { CONTENT_KINDS, SETTING_KEYS, siteContent } from "@/modules/site-content";
import { INVALID_INPUT, runSettingsAction } from "../settings/run-action";
import type { ActionResult } from "../settings/run-action";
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

export async function rejectAnnouncementAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const id = idSchema.safeParse(input.id);
  const reason = z.string().max(500).safeParse(input.reason);
  if (!id.success || !reason.success) return INVALID_INPUT;
  return run("content.publish", (tx, actor) => siteContent.rejectAnnouncement(tx, actor, id.data, reason.data));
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
