---
status: accepted
---

# บังคับกฎการเงินที่ฐานข้อมูลด้วย trigger และ constraint

ห้ามแก้/ลบ `journal_entries`, `journal_lines`, `audit_logs` และรายการที่ Post แล้ว, และเดบิตต้องเท่าเครดิตต่อ entry ถูกบังคับด้วย trigger/constraint ใน migration ไม่ใช่แค่ในโค้ดแอป เพราะ Prisma, สคริปต์ หรือ SQL ที่รันมือในอนาคตอาจข้ามโค้ดแอปได้ และกฎเหล่านี้เป็นหัวใจของความน่าเชื่อถือทางบัญชีของมูลนิธิ

## Considered Options

- ตรวจเฉพาะในโมดูล `ledger`/`approval`: ถูกปฏิเสธ เพราะป้องกันได้เฉพาะเส้นทางที่ผ่านโค้ดแอป

## Consequences

- migration ที่มี trigger ต้องเขียน SQL มือ Prisma schema ไม่สะท้อน trigger เหล่านี้
- เทสต้องรันกับ PostgreSQL จริง ไม่ใช่ตัวจำลอง
- การแก้ข้อมูลผิดต้องผ่านการกลับรายการเท่านั้น แม้ผู้ดูแลฐานข้อมูลก็แก้ตรงไม่ได้โดยไม่ปิด trigger
