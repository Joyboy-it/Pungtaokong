// คัดลอกไฟล์ประกอบของ PDF.js (worker ฟอนต์มาตรฐาน cmaps wasm icc) ไปที่ public/pdfjs ให้หน้าอัปโหลดหนังสือโหลดจากโดเมนเดียวกัน
// โฟลเดอร์ปลายทางสร้างใหม่ทุกครั้งและไม่ commit (อยู่ใน .gitignore) รันอัตโนมัติก่อน dev และ build
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, "node_modules", "pdfjs-dist");
const to = path.join(root, "public", "pdfjs");

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
await cp(path.join(from, "build", "pdf.worker.min.mjs"), path.join(to, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  await cp(path.join(from, dir), path.join(to, dir), { recursive: true });
}
console.log("คัดลอกไฟล์ประกอบของ PDF.js ไปที่ public/pdfjs แล้ว");
