# แผน: เปลี่ยนแถบถามการฝังเป็นการ์ดลอย

ผู้ใช้อนุมัติให้เปลี่ยนจากแถบในหน้าเป็นการ์ดลอยที่ไม่ล็อกหน้าจอ

**เป้าหมาย:** แจ้งเตือนการฝังเป็น `position: fixed` ไม่มีฉากหลังทึบ ไม่ใช่ dialog บนมือถืออยู่เหนือแถบบริจาค บนจอกว้างอยู่มุมซ้ายล่าง

ไม่เปลี่ยนคุกกี้ `pungtaokong-consent`, server action, การปิด iframe หรือข้อความ `/privacy`

## วิธีตรวจ

- `tests/ui/site-shell.test.tsx` การ์ดไม่ใช่ modal, CSS เป็น `position: fixed`, animation อยู่ใต้ `prefers-reduced-motion: no-preference`, ไม่ใช้สีทอง
- `tests/ui/embed-consent.test.ts`
- `npx tsc --noEmit` และ eslint ของไฟล์ที่แก้
- เบราว์เซอร์ที่ 375, 768, 1440 และซูม 200% การ์ดไม่ทับปุ่มบริจาคและไม่ล้นจอ
