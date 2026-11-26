const bangkokParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** วันที่ตามเวลาไทย รูปแบบ YYYY-MM-DD */
export function bangkokDate(at: Date): string {
  const parts = Object.fromEntries(
    bangkokParts.formatToParts(at).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** ปี ค.ศ. ตามเวลาไทย */
export function bangkokYear(at: Date): number {
  return Number(bangkokDate(at).slice(0, 4));
}

const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** วันที่แบบไทย ปี พ.ศ. ตามเวลาไทย เช่น 26 พ.ย. 2569 */
export function formatThaiDate(at: Date): string {
  const [year, month, day] = bangkokDate(at).split("-").map(Number) as [number, number, number];
  return `${day} ${THAI_MONTHS[month - 1]} ${year + 543}`;
}
