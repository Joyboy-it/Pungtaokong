/**
 * รัน: npm run db:seed (ใช้ฐานข้อมูลตาม env ซึ่งต้องเป็นฐานท้องถิ่นเท่านั้น ดู src/lib/db.ts)
 * ข้อมูลที่ใส่เป็นข้อมูลทดสอบ รอนักบัญชียืนยัน
 */
import { prisma, withTransaction } from "../src/lib/db";
import { seedChart } from "./seed-chart";

async function main() {
  await withTransaction(seedChart);
  const accounts = await prisma.account.count();
  const categories = await prisma.category.count();
  console.log(`seed complete: ${accounts} accounts, ${categories} categories`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
