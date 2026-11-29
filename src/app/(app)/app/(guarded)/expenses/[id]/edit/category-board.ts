export type BoardCategory = { id: string; label: string };
export type CategoryTile = { id: string; label: string; name: string };
export type CategoryGroup = { name: string; tiles: CategoryTile[] };

const SEPARATOR = " › ";
const byThai = (a: string, b: string) => a.localeCompare(b, "th");

/** จัดป้าย "หมวดหลัก › ชื่อ" เป็นกลุ่ม ตัดตัวคั่นครั้งแรกเท่านั้น */
export function groupCategories(categories: BoardCategory[]): CategoryGroup[] {
  const groups = new Map<string, CategoryTile[]>();
  for (const category of categories) {
    const cut = category.label.indexOf(SEPARATOR);
    const name = cut === -1 ? category.label : category.label.slice(0, cut);
    const tileName = cut === -1 ? category.label : category.label.slice(cut + SEPARATOR.length);
    const tiles = groups.get(name) ?? [];
    tiles.push({ id: category.id, label: category.label, name: tileName });
    groups.set(name, tiles);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => byThai(a, b))
    .map(([name, tiles]) => ({ name, tiles: tiles.sort((a, b) => byThai(a.name, b.name)) }));
}
