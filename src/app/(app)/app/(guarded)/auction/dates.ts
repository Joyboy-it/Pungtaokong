/** จำนวนวันจาก from ถึง to (YYYY-MM-DD ทั้งคู่) บวก = to อยู่หลัง from */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** วันที่ YYYY-MM-DD บวกจำนวนวัน (ใช้ค่าเริ่มต้นวันครบกำหนด = วันประมูล + 14 วัน ให้ตรงกับฝั่งเซิร์ฟเวอร์) */
export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** ระยะเวลาเกินกำหนดเป็นข้อความ */
export const overdueText = (daysOverdue: number): string =>
  daysOverdue > 0 ? `เกินกำหนด ${daysOverdue} วัน` : daysOverdue === 0 ? "ครบกำหนดวันนี้" : `อีก ${-daysOverdue} วันจึงครบกำหนด`;
