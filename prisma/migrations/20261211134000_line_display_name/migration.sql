-- ชื่อที่แสดงใน LINE แยกจากชื่อเจ้าหน้าที่ในระบบ ว่างได้เมื่อยังไม่ได้รับจาก LINE
ALTER TABLE "users" ADD COLUMN "line_display_name" VARCHAR(100);
