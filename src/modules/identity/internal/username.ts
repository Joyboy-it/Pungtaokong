/** ชื่อผู้ใช้ที่เก็บจริง: ตัวพิมพ์เล็ก ความยาว 3–30 ใช้ a-z ตัวเลข และขีดล่าง */
export function normalizeUsername(raw: string): string | null {
  const username = raw.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return null;
  return username;
}
