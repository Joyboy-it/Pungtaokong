/** สลับลำดับสำเนา ไม่แก้แถวเดิม ใช้หลังอ่านแคช เพื่อให้ทุกครั้งที่เปิดหน้าได้ลำดับใหม่ */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const current = copy[i];
    const next = copy[j];
    if (current === undefined || next === undefined) continue;
    copy[i] = next;
    copy[j] = current;
  }
  return copy;
}
