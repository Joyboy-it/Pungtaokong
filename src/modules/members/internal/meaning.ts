/** ความหมายสั้นตามเสียงเลขมงคลจีนที่คนไทยใช้กัน ไม่ใช่คำทำนาย */
const DIGIT: Record<string, string> = {
  "0": "สมบูรณ์",
  "1": "ผู้นำ",
  "2": "ง่าย",
  "3": "งอกงาม",
  "4": "ไม่มงคล",
  "5": "ตัวฉัน",
  "6": "ราบรื่น",
  "7": "มั่นใจ",
  "8": "ร่ำรวย",
  "9": "ยืนยาว",
};

/** ประโยคที่คนจำทั้งชุด กฎประกอบหลักเลขพูดความหมายนี้ไม่ได้ */
const PHRASE: Record<string, string> = {
  "168": "รวยตลอดทาง",
  "518": "ฉันจะร่ำรวย",
  "520": "ฉันรักเธอ",
  "1314": "รักตลอดชีวิต",
};

/** คำอธิบายเต็มของแต่ละหลัก ใช้ในข้อความที่ขึ้นเมื่อชี้เมาส์ */
const DETAIL: Record<string, string> = {
  "0": "หลัก 0 เป็นวงกลมที่ครบ หมายถึงความสมบูรณ์และจุดเริ่มต้น",
  "1": "หลัก 1 คือความเป็นหนึ่ง หมายถึงผู้นำและความเป็นตัวของตัวเอง",
  "2": "หลัก 2 เสียงคล้ายคำว่าง่าย หมายถึงเรื่องที่คล่องและมีความเป็นคู่",
  "3": "หลัก 3 เสียงคล้ายคำว่าเกิด หมายถึงการงอกงามและชีวิตที่เติบโต",
  "4": "หลัก 4 เสียงคล้ายคำว่าทุกข์หรือจบ จึงถือว่าไม่มงคลในความเชื่อจีน",
  "5": "หลัก 5 เสียงคล้ายคำว่าตัวฉัน ใช้แทนตัวเจ้าของเลข",
  "6": "หลัก 6 เสียงคล้ายคำว่าลื่นไหล หมายถึงทางราบรื่นและโชคที่ผ่านเข้ามา",
  "7": "หลัก 7 หมายถึงความแน่นอนและความมั่นใจว่าสิ่งที่ตั้งใจจะสำเร็จ",
  "8": "หลัก 8 เสียงคล้ายคำว่าร่ำรวย หมายถึงทรัพย์และความก้าวหน้า",
  "9": "หลัก 9 เสียงคล้ายคำว่ายืนนาน หมายถึงความยั่งยืนและอายุยืน",
};

const PHRASE_LONG: Record<string, string> = {
  "168": "168 เป็นเลขที่คนจำว่ารวยตลอดทาง เพราะหนึ่งนำทาง หกราบรื่น และแปดคือทรัพย์",
  "518": "518 เป็นเลขที่คนจำว่าฉันจะร่ำรวย เพราะห้าแทนตัวฉัน หนึ่งคือความตั้งใจ และแปดคือทรัพย์",
  "520": "520 เป็นเลขที่คนจำว่าฉันรักเธอ ใช้สื่อความรัก",
  "1314": "1314 เป็นเลขที่คนจำว่ารักตลอดชีวิต หมายถึงอยู่ด้วยกันไปทั้งชีวิต",
};

/** ความหมายของรหัสที่เป็นตัวเลข รหัสที่ไม่ได้เป็นเลขล้วนได้ข้อความว่าง */
export function numberMeaning(code: string): string {
  const digits = code.trim().replace(/^0+/, "");
  if (!/^[1-9][0-9]{0,7}$/.test(digits)) return "";
  const phrase = PHRASE[digits];
  if (phrase) return phrase;
  const words = [...digits].map((digit) => DIGIT[digit] ?? "");
  if (words.some((word) => word === "")) return "";
  if (words.length > 1 && words.every((word) => word === words[0])) return `${words[0]}มาก`;
  if (words.length === 1) return words[0] ?? "";
  if (words.length === 2) return `${words[0]}แล้ว${words[1]}`;
  if (words.length <= 4) return words.join(" · ");
  return `ลงท้ายด้วย${words[words.length - 2]}แล้ว${words[words.length - 1]}`;
}

/** คำอธิบายยาวของเลขเดียวกัน ใช้แสดงเมื่อชี้เมาส์ */
export function numberMeaningLong(code: string): string {
  const digits = code.trim().replace(/^0+/, "");
  const short = numberMeaning(digits);
  if (!short) return "";
  const seen = new Set<string>();
  const details: string[] = [];
  for (const digit of digits) {
    if (seen.has(digit)) continue;
    seen.add(digit);
    const line = DETAIL[digit];
    if (line) details.push(line);
  }
  const repeated = digits.length > 1 && seen.size === 1;
  const named = PHRASE_LONG[digits];
  const lead = named
    ? named
    : repeated
      ? `เลข ${digits} ซ้ำหลักเดียวกันทุกหลัก จึงอ่านแรงขึ้นว่า${short}`
      : `เลข ${digits} รวมความได้ว่า${short}`;
  return `${lead} ${details.join(" ")}`;
}
