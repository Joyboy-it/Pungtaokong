/**
 * ใส่สินค้าตัวอย่าง P001–P033 ลงฐานข้อมูลท้องถิ่น
 * รัน: npm run auction:seed-products
 * ผ่าน auction.products.create จึงตรวจสิทธิ์และลง audit log
 * รันซ้ำได้ โดยข้ามรหัสที่มีอยู่แล้ว
 */
import { prisma } from "../../src/lib/db";
import { auction } from "../../src/modules/auction";
import { resolveActor } from "../../src/modules/identity";
import { sampleProducts } from "./data";

async function makerId(): Promise<string> {
  const preferred = await prisma.user.findUnique({
    where: { username: "test" },
    select: { id: true, roles: { select: { role: true } } },
  });
  if (preferred?.roles.some((role) => role.role === "maker")) return preferred.id;

  const maker = await prisma.user.findFirst({
    where: { roles: { some: { role: "maker" } } },
    select: { id: true, username: true },
    orderBy: { createdAt: "asc" },
  });
  if (!maker) throw new Error("ไม่พบบัญชีผู้บันทึก (บทบาท maker) สร้างบัญชีนี้ก่อนแล้วรันใหม่");
  console.log(`ใช้บัญชีผู้บันทึก ${maker.username ?? maker.id}`);
  return maker.id;
}

async function main() {
  const actorId = await makerId();
  const products = sampleProducts();
  const existing = await prisma.auctionProduct.findMany({
    where: { code: { in: products.map((row) => row.code) } },
    select: { code: true },
  });
  const have = new Set(existing.map((row) => row.code));
  const pending = products.filter((row) => !have.has(row.code));
  for (const code of have) console.log(`ข้าม (มีแล้ว) ${code}`);
  if (pending.length === 0) {
    console.log("ไม่มีสินค้าตัวอย่างที่ต้องเพิ่ม");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      const actor = await resolveActor(tx, actorId);
      for (const row of pending) {
        await auction.products.create(tx, actor, row);
        console.log(`เพิ่ม ${row.code} ${row.name}`);
      }
    },
    { timeout: 60_000 },
  );
  console.log(`เพิ่มสินค้าตัวอย่าง ${pending.length} รายการ`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
