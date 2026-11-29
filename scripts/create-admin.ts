/**
 * สร้างผู้ดูแลระบบคนแรก รัน: npm run admin:create
 * ใช้ได้ครั้งเดียว (เมื่อยังไม่มีผู้ดูแลระบบ) รหัสผ่านพิมพ์ตอนรัน ไม่แสดงบนหน้าจอ และไม่ถูกบันทึกในไฟล์ใด
 */
import { Writable } from "node:stream";
import { createInterface } from "node:readline/promises";
import { prisma, withTransaction } from "../src/lib/db";
import { MIN_PASSWORD_LENGTH } from "../src/lib/password-policy";
import { IdentityError, bootstrapAdmin } from "../src/modules/identity";

const MESSAGES: Partial<Record<string, string>> = {
  WEAK_PASSWORD: `รหัสผ่านสั้นเกินไป ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`,
  INVALID_EMAIL: "รูปแบบอีเมลไม่ถูกต้อง",
  EMAIL_TAKEN: "อีเมลนี้ถูกใช้แล้ว",
  USERNAME_TAKEN: "ชื่อผู้ใช้นี้ถูกใช้แล้ว",
  INVALID_USERNAME: "ชื่อผู้ใช้ใช้ได้เฉพาะตัวอักษรภาษาอังกฤษตัวเล็ก ตัวเลข และขีดล่าง ความยาว 3 ถึง 30 ตัว",
  ALREADY_BOOTSTRAPPED: "มีผู้ดูแลระบบอยู่แล้ว ให้สร้างบัญชีใหม่จากหน้าจัดการผู้ใช้",
};

let muted = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!muted) process.stdout.write(chunk);
    callback();
  },
});

async function main() {
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  try {
    const name = (await rl.question("ชื่อ-นามสกุล: ")).trim();
    const email = (await rl.question("อีเมล: ")).trim();
    const username = (await rl.question("ชื่อผู้ใช้สำหรับเข้าสู่ระบบ (เว้นว่างได้): ")).trim();
    muted = true;
    process.stdout.write(`รหัสผ่าน (อย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร, พิมพ์แล้วจะไม่แสดง): `);
    const password = await rl.question("");
    process.stdout.write("\nพิมพ์รหัสผ่านอีกครั้ง: ");
    const again = await rl.question("");
    muted = false;
    process.stdout.write("\n");

    if (password !== again) {
      console.error("รหัสผ่านสองครั้งไม่ตรงกัน ยังไม่ได้สร้างบัญชี");
      process.exitCode = 1;
      return;
    }
    if (name.length === 0) {
      console.error("ต้องกรอกชื่อ ยังไม่ได้สร้างบัญชี");
      process.exitCode = 1;
      return;
    }

    await withTransaction((tx) => bootstrapAdmin(tx, { name, email, password, ...(username ? { username } : {}) }));
    console.log(`สร้างผู้ดูแลระบบสำเร็จ: ${username || email}`);
  } finally {
    rl.close();
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof IdentityError ? (MESSAGES[error.code] ?? error.message) : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
