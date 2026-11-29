const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** ซีซันคือเดือนของวันประมูล (หรือวันยกมา) ตามวันที่ที่เก็บไว้ ไม่มีคอลัมน์แยก */
export function seasonOf(day: string): { key: string; label: string } {
  const [year, month] = day.split("-");
  const index = Number(month) - 1;
  const name = THAI_MONTHS[index] ?? month;
  return { key: `${year}-${month}`, label: `${name} ${Number(year) + 543}` };
}
