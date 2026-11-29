import type { Tx } from "@/lib/db";
import { settings } from "@/modules/settings";

export type WizardOptions = {
  categories: { id: string; label: string }[];
};

/**
 * ตัวเลือกของหน้าบันทึกรายจ่าย: หมวดรายจ่ายที่เลือกได้ (ยังใช้งาน และไม่มีหมวดย่อยที่ใช้งานอยู่ ตรงกับกฎของ expenses)
 * แสดงเป็น "หมวดหลัก › หมวดย่อย"
 */
export async function loadWizardOptions(tx: Tx): Promise<WizardOptions> {
  const all = await settings.listCategories(tx, { kind: "expense" });
  const active = all.filter((c) => c.active);
  const hasChildren = new Set(active.flatMap((c) => (c.parentId ? [c.parentId] : [])));
  const names = new Map(all.map((c) => [c.id, c.name]));
  const categories = active
    .filter((c) => !hasChildren.has(c.id))
    .map((c) => ({ id: c.id, label: c.parentId ? `${names.get(c.parentId) ?? ""} › ${c.name}` : c.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "th"));
  return { categories };
}
