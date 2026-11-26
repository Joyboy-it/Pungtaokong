import type { Tx } from "@/lib/db";

/** ชื่อผู้ใช้สำหรับแสดงในประวัติ คืนเฉพาะ id ที่ขอและมีอยู่จริง ไม่คืนอีเมลหรือข้อมูลอื่น */
export async function displayNames(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const users = await tx.user.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true },
  });
  return new Map(users.map((u) => [u.id, u.name]));
}
