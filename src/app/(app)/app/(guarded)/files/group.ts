import type { FileCatalogItem } from "@/modules/documents";

export type FileGroup = { category: string; items: FileCatalogItem[] };
export type FileSection = { section: "income" | "expense"; groups: FileGroup[] };

const ORDER = ["income", "expense"] as const;

/** จัดไฟล์เป็นรายรับแล้วรายจ่าย และในแต่ละส่วนตามชื่อหมวดภาษาไทย ส่วนที่ว่างไม่ถูกสร้าง */
export function groupCatalog(items: FileCatalogItem[]): FileSection[] {
  return ORDER.flatMap((section) => {
    const inSection = items.filter((item) => item.section === section);
    if (inSection.length === 0) return [];
    const byCategory = new Map<string, FileCatalogItem[]>();
    for (const item of inSection) {
      const list = byCategory.get(item.category) ?? [];
      list.push(item);
      byCategory.set(item.category, list);
    }
    const groups = [...byCategory.entries()]
      .sort(([a], [b]) => a.localeCompare(b, "th"))
      .map(([category, group]) => ({
        category,
        items: group.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime() || a.id.localeCompare(b.id)),
      }));
    return [{ section, groups }];
  });
}
