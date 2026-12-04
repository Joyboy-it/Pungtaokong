# แผน: ขอความยินยอมก่อนฝัง Facebook และ Google Maps

ผู้ใช้อนุมัติแผนนี้แล้วให้ลงมือ เลข ADR ที่ใช้คือ 0016 เพราะ 0015 ถูกใช้กับหนังสือและวารสารไปแล้ว

**เป้าหมาย:** หน้าสาธารณะไม่โหลด iframe ของ Facebook หรือ Google Maps จนกว่าผู้เยี่ยมชมจะเลือก และเก็บการเลือกไว้ในคุกกี้ `pungtaokong-consent`

ไม่แตะ db, auth, permissions, audit log, approval หรือ accounting และไม่เพิ่มแพ็กเกจ

## สิ่งที่ลงมือ

- `consent.ts` ถอดค่า `1.f0.m0` `1.f1.m0` `1.f0.m1` `1.f1.m1` ค่าอื่นถือว่ายังไม่เลือก
- `consent-action.ts` เขียนคุกกี้เมื่อได้ boolean ทั้งคู่ อายุ 180 วัน `httpOnly` `SameSite=Lax`
- ฟีดและแผนที่ไม่ใส่ `src` จนกว่าแฟล็กของอันนั้นจะเปิด ลิงก์แท็บใหม่แสดงตลอด
- แถบถามอยู่ใต้ Header ในกระแสเอกสาร ไม่ใช่ dialog
- หน้านโยบายบอกคุกกี้เซสชัน คุกกี้ภาษา และการฝังสองอย่าง และยังป้ายให้ผู้เชี่ยวชาญกฎหมายตรวจ

## วิธีตรวจ

- `tests/ui/embed-consent.test.ts`
- `tests/ui/site-home.test.tsx`
- `tests/ui/site-shell.test.tsx`
- `tests/ui/site-pages.test.tsx`
- `npx tsc --noEmit` และ `npm run lint`
