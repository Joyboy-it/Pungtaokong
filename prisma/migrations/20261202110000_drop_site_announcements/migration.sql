-- ถอดบอร์ดประกาศออกจากเว็บสาธารณะ หน้าแรกแสดงฟีด Facebook แทน (ADR 0013)
-- ข้อมูลประกาศในตารางนี้หายถาวร ผู้ใช้ยืนยันแล้ว ประวัติใน audit_log (entity_type = 'site_announcement') ไม่ถูกลบ
-- ข้อจำกัด (CHECK) และดัชนีของตารางหายไปพร้อมกับตาราง ไม่มีตารางอื่นอ้างถึงตารางนี้ด้วย foreign key

-- DropTable
DROP TABLE "site_announcements";
