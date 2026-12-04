import { MAP_EMBED_DEFAULT } from "@/modules/site-content/map";
import { HERO_BUTTON_DEFAULTS, NOTICE_LINK_DEFAULT } from "@/modules/site-content/kinds";
import { FOUNDATION_NAME } from "../content";

// ข้อความตัวอย่างสำรองของเว็บไซต์สาธารณะ ใช้เฉพาะค่าตั้งที่ยังไม่เคยเผยแพร่จาก /app/site/settings
// (โครงการ ข่าว ประกาศ เสียงผู้ใช้ และผู้สนับสนุนอ่านจากฐานข้อมูลเท่านั้น) ตัวเลขไม่ได้ดึงจากบัญชี ไม่ใช้หน่วยเงิน (ดู pages/public-site.md)

export { FOUNDATION_NAME };

export const TAGLINE = "ช่วยเหลือผู้ที่ต้องการ ด้วยความโปร่งใสและความไว้วางใจ";

export const NOTICE = {
  text: "ประกาศด่วน: ขณะนี้เปิดรับบริจาคช่วยเหลือผู้ประสบภัย",
  linkLabel: "ดูช่องทางบริจาค",
  href: NOTICE_LINK_DEFAULT as string,
  showUntil: null as string | null,
};

export const HERO = {
  heading: "ร่วมกันสร้างโอกาสให้ผู้ที่ต้องการความช่วยเหลือ",
  lead: "มูลนิธิทำงานเพื่อชุมชน ทุกโครงการเปิดเผยความคืบหน้าให้ตรวจสอบได้",
  imageSrc: "/backgrounds/site.jpg",
  imageAlt: "ภาพตัวอย่างของมูลนิธิ",
  imageWidth: 1024,
  imageHeight: 576,
  ...HERO_BUTTON_DEFAULTS,
};

export const STATS = [
  { value: "1,200", unit: "คน", label: "ได้รับความช่วยเหลือแล้ว" },
  { value: "18", unit: "โครงการ", label: "ดำเนินการสำเร็จ" },
  { value: "5", unit: "ปี", label: "ที่ทำงานเพื่อชุมชน" },
];

export const WAYS = [
  { title: "บริจาค", help: "ร่วมสนับสนุนโครงการของมูลนิธิ", href: "/donate", cta: "ดูช่องทางบริจาค" },
  { title: "เป็นอาสาสมัคร", help: "ร่วมลงพื้นที่กับทีมงาน", href: "/contact", cta: "ติดต่อสมัครอาสา" },
  { title: "เป็นพันธมิตร", help: "องค์กรที่ต้องการร่วมงานกับมูลนิธิ", href: "/contact", cta: "ติดต่อเรา" },
];

export const CONTACT = {
  address: "ที่อยู่ของมูลนิธิ (กรุณาแก้ไข)",
  phone: "02-000-0000",
  email: "contact@example.org",
  hours: "จันทร์-ศุกร์ 09:00-16:00",
  lineOa: "ยังไม่ได้ตั้งค่า LINE OA",
  mapUrl: MAP_EMBED_DEFAULT,
};

/** ใส่ลิงก์ Social จริงเมื่อพร้อม ถ้าว่าง Footer จะไม่แสดงหัวข้อ Social */
export const SOCIAL_LINKS: { label: string; href: string }[] = [];

export const DONATE_CHANNELS = {
  note: "ช่องทางด้านล่างเป็นข้อมูลตัวอย่าง ใส่ข้อมูลบัญชีจริงของมูลนิธิก่อนเผยแพร่ ระบบนี้ยังไม่รับเงินออนไลน์",
  bankName: "ธนาคาร (ตัวอย่าง)",
  accountName: "ชื่อบัญชีมูลนิธิ (ตัวอย่าง)",
  accountNo: "000-0-00000-0",
  promptPay: "000-000-0000",
};

export const ABOUT = {
  history: "มูลนิธิก่อตั้งขึ้นเพื่อช่วยเหลือผู้ที่ต้องการความช่วยเหลือในชุมชน (ข้อความตัวอย่าง กรุณาแก้ไข)",
  vision: "ชุมชนที่ทุกคนมีโอกาสเท่าเทียมกัน",
  mission: [
    "สนับสนุนการศึกษาของเด็กและเยาวชน",
    "ดูแลผู้สูงอายุและผู้ที่ต้องการความช่วยเหลือ",
    "เปิดเผยการใช้เงินบริจาคอย่างโปร่งใส",
  ],
  board: "รายชื่อคณะกรรมการ (ยังไม่ได้ใส่ข้อมูล)",
  team: "รายชื่อทีมงาน (ยังไม่ได้ใส่ข้อมูล)",
  license: "เลขทะเบียนมูลนิธิและใบอนุญาต (ยังไม่ได้ใส่ข้อมูล)",
};
