/**
 * สินค้าตัวอย่างจากทะเบียนระบบเก่า ใช้ให้หน้าสินค้ามีข้อมูลครบให้ดู
 * ไม่ใช่รายการการเงิน จำนวนในทะเบียนไม่ลดเมื่อขาย
 */
import type { ProductInput, ProductStatus } from "../../src/modules/auction";

type SheetStatus = "ใช้งาน" | "หยุดใช้งาน";

type SheetRow = {
  code: string;
  name: string;
  /** สถานที่ตามแผ่น วงเล็บเป็นเครื่องหมายหุ้ม "(ว่าง)" แปลว่าไม่ระบุสถานที่ */
  location: string;
  salePrice: string;
  cost: string;
  stockQty: number;
  unit: string;
  status: SheetStatus;
};

const SHEET: SheetRow[] = [
  { code: "P001", name: "ล๊อตเตอร์รี่", location: "(ผู้ประมูล)", salePrice: "0", cost: "80", stockQty: 400, unit: "ชุด", status: "ใช้งาน" },
  { code: "P002", name: "ส้ม", location: "(เทวดาฟ้าดิน)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P003", name: "ส้มจานแรก", location: "(เทวดาฟ้าดิน)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P004", name: "ส้มจานสุดท้าย", location: "(เจ้าที่)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P005", name: "ผลไม้ 5 อย่าง", location: "(เทวดาฟ้าดิน)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P006", name: "ผลไม้ 5 อย่าง", location: "(เล่าปี่เถ่ากง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P007", name: "ผลไม้ 5 อย่าง", location: "(เจ้าแม่กวนอิม)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P008", name: "ผลไม้ 5 อย่าง", location: "(เจ้าพ่อเสือ)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P009", name: "ผลไม้ 5 อย่าง", location: "(เทพเจ้าโชคลาภ)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P010", name: "ผลไม้ 5 อย่าง", location: "(อั่งฮู้ซื่อกง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P011", name: "ผลไม้ 5 อย่าง", location: "(เจ้าที่)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P012", name: "สิงโต", location: "(เจ้าที่)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P013", name: "สิงโต", location: "(เทวดาฟ้าดิน)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P014", name: "สิงโต", location: "(เล่าปี่เถ่ากง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P015", name: "สิงโต", location: "(เทพเจ้าโชคลาภ)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P016", name: "เจดีย์", location: "(เทวดาฟ้าดิน)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P017", name: "แอปเปิ้ล", location: "(ว่าง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P018", name: "สาลี่", location: "(ว่าง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P019", name: "แอปเปิ้ล + สาลี่", location: "(ว่าง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P020", name: "เต๊งลั้ง", location: "(ว่าง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P021", name: "ผ้าห่มแดง", location: "(ว่าง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P022", name: "ที่กงเต็ง", location: "(ว่าง)", salePrice: "1000", cost: "300", stockQty: 5, unit: "ชุด", status: "ใช้งาน" },
  { code: "P023", name: "ส้ม", location: "(อั่งฮู้ซือกง)", salePrice: "1000", cost: "100", stockQty: 10, unit: "ชุด", status: "ใช้งาน" },
  { code: "P024", name: "ส้ม", location: "อากง", salePrice: "1000", cost: "300", stockQty: 10, unit: "ชุด", status: "ใช้งาน" },
  { code: "P025", name: "สิงโต", location: "ทีกง", salePrice: "1000", cost: "300", stockQty: 10, unit: "ชุด", status: "ใช้งาน" },
  { code: "P026", name: "ส้ม", location: "เล่าปี่เถากง", salePrice: "1000", cost: "300", stockQty: 10, unit: "ชุด", status: "ใช้งาน" },
  { code: "P027", name: "ส้ม", location: "เจ้าพ่อเสือ", salePrice: "1000", cost: "300", stockQty: 10, unit: "ชุด", status: "ใช้งาน" },
  { code: "P028", name: "สิงโต", location: "อากง", salePrice: "1000", cost: "0", stockQty: 0, unit: "ชุด", status: "ใช้งาน" },
  { code: "P029", name: "ส้ม", location: "เจ้าแม่กวนอิม", salePrice: "1000", cost: "0", stockQty: 0, unit: "ชุด", status: "ใช้งาน" },
  { code: "P030", name: "ส้ม", location: "เทพเจ้าแห่งโชคลาภ", salePrice: "1000", cost: "0", stockQty: 0, unit: "ชุด", status: "ใช้งาน" },
  { code: "P031", name: "ส้ม", location: "เจ้าที่", salePrice: "1000", cost: "0", stockQty: 0, unit: "ชุด", status: "ใช้งาน" },
  { code: "P032", name: "โคมไฟหน้า ศาล", location: "หน้าศาล", salePrice: "1000", cost: "0", stockQty: 0, unit: "ชุด", status: "ใช้งาน" },
  { code: "P033", name: "ผลไม้ 5 อย่าง", location: "(อากง)", salePrice: "1000", cost: "0", stockQty: 0, unit: "ชุด", status: "ใช้งาน" },
];

/** ตัดวงเล็บหุ้มออก และถือว่า "ว่าง" คือไม่ระบุสถานที่ */
export function catalogLocation(raw: string): string | undefined {
  const inner = raw.trim().replace(/^\((.*)\)$/u, "$1").trim();
  if (inner === "" || inner === "ว่าง") return undefined;
  return inner;
}

function statusOf(word: SheetStatus): ProductStatus {
  return word === "ใช้งาน" ? "active" : "inactive";
}

export function sampleProducts(): (ProductInput & { code: string })[] {
  return SHEET.map((row) => {
    const location = catalogLocation(row.location);
    return {
      code: row.code,
      name: row.name,
      ...(location ? { location } : {}),
      salePrice: row.salePrice,
      cost: row.cost,
      stockQty: row.stockQty,
      unit: row.unit,
      status: statusOf(row.status),
    };
  });
}
