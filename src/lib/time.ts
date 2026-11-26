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
