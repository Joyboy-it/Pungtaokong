import type { Tx } from "@/lib/db";
import { isLanguage, type Language } from "@/i18n";
import { record } from "@/modules/audit";
import { IdentityError } from "./errors";
import type { Actor } from "./permissions";

export const TEXT_SIZES = ["normal", "large", "xlarge"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

function isTextSize(value: unknown): value is TextSize {
  return TEXT_SIZES.includes(value as TextSize);
}

export async function getTextSize(tx: Tx, userId: string): Promise<TextSize> {
  const row = await tx.userPreference.findUnique({ where: { userId }, select: { textSize: true } });
  return row && isTextSize(row.textSize) ? row.textSize : "normal";
}

/** ผู้ใช้ตั้งขนาดตัวอักษรของตัวเองเท่านั้น (ใช้ `by.id`) */
export async function setTextSize(tx: Tx, by: Actor, size: TextSize): Promise<void> {
  if (!isTextSize(size)) {
    throw new IdentityError("INVALID_TEXT_SIZE", "Text size must be normal, large or xlarge");
  }
  const before = await getTextSize(tx, by.id);
  await tx.userPreference.upsert({
    where: { userId: by.id },
    create: { userId: by.id, textSize: size },
    update: { textSize: size },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "user_preference",
    entityId: by.id,
    action: "set_text_size",
    before: { textSize: before },
    after: { textSize: size },
  });
}

export async function getLanguage(tx: Tx, userId: string): Promise<Language> {
  const row = await tx.userPreference.findUnique({ where: { userId }, select: { language: true } });
  return row && isLanguage(row.language) ? row.language : "th";
}

/** ผู้ใช้ตั้งภาษาของตัวเองเท่านั้น (ใช้ `by.id`) */
export async function setLanguage(tx: Tx, by: Actor, language: Language): Promise<void> {
  if (!isLanguage(language)) {
    throw new IdentityError("INVALID_LANGUAGE", "Language must be th, en or zh-Hant");
  }
  const before = await getLanguage(tx, by.id);
  await tx.userPreference.upsert({
    where: { userId: by.id },
    create: { userId: by.id, textSize: "normal", language },
    update: { language },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "user_preference",
    entityId: by.id,
    action: "set_language",
    before: { language: before },
    after: { language },
  });
}
