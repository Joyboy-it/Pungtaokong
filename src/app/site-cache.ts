import { revalidateTag } from "next/cache";

/** แท็กของข้อมูลเว็บสาธารณะที่แคชไว้ (อ่านผ่าน unstable_cache) */
export const SITE_CACHE_TAG = "site-content";

/** เรียกหลังเผยแพร่ เลิกแสดง หรือแก้เนื้อหา เพื่อให้หน้าเว็บสาธารณะอ่านข้อมูลใหม่ทันที (เรียกได้เฉพาะฝั่งเซิร์ฟเวอร์) */
export function revalidateSite(): void {
  revalidateTag(SITE_CACHE_TAG, { expire: 0 });
}
