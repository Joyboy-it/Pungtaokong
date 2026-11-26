import { prisma, withTransaction, type Tx } from "@/lib/db";

class RolledBack extends Error {}

/** รัน fn ใน transaction แล้วย้อนกลับเสมอ จึงไม่ทิ้งข้อมูลในฐาน */
export async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      await fn(tx);
      throw new RolledBack();
    });
  } catch (error) {
    if (error instanceof RolledBack) return;
    throw error;
  }
}

export async function disconnect(): Promise<void> {
  await prisma.$disconnect();
}
