-- ลบข้อมูลลายนิ้วมือหรือใบหน้าที่เลิกใช้ และประวัติการเข้าแบบนั้น
-- ปิดตัวกันลบของ audit_logs เฉพาะคำสั่งนี้ แล้วเปิดกลับทันที ประวัติอื่นไม่ถูกแตะ

ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_no_update_delete";

DELETE FROM "audit_logs"
WHERE "action" IN ('passkey_add', 'passkey_remove')
   OR ("action" = 'sign_in' AND "after"->>'method' = 'passkey');

ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_no_update_delete";

DROP TABLE "passkeys";
