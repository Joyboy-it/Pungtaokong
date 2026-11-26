import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { settings } from "@/modules/settings";
import { treasury } from "@/modules/treasury";

export type WizardOptions = {
  categories: { id: string; label: string }[];
  purposes: { id: string; name: string }[];
};

/**
 * ตัวเลือกของ wizard: หมวดรายจ่ายที่เลือกได้ (ยังใช้งาน และไม่มีหมวดย่อยที่ใช้งานอยู่ ตรงกับกฎของ expenses)
 * แสดงเป็น "หมวดหลัก › หมวดย่อย" และวัตถุประสงค์ที่ยังใช้งาน (ชื่ออย่างเดียว ไม่มียอด)
 */
export async function loadWizardOptions(tx: Tx, actor: Actor): Promise<WizardOptions> {
  const all = await settings.listCategories(tx, { kind: "expense" });
  const active = all.filter((c) => c.active);
  const hasChildren = new Set(active.flatMap((c) => (c.parentId ? [c.parentId] : [])));
  const names = new Map(all.map((c) => [c.id, c.name]));
  const categories = active
    .filter((c) => !hasChildren.has(c.id))
    .map((c) => ({ id: c.id, label: c.parentId ? `${names.get(c.parentId) ?? ""} › ${c.name}` : c.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "th"));
  const purposes = await treasury.listPurposes(tx, actor, { activeOnly: true });
  return { categories, purposes: purposes.map(({ id, name }) => ({ id, name })) };
}
