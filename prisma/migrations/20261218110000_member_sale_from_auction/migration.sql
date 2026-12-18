-- ระบุว่ารายการจำหน่ายรหัสสมาชิกมาจากเลขประมูล เพื่อคงสีบัตรทอง VIP เมื่อลงทะเบียนแล้ว
ALTER TABLE "member_code_sales" ADD COLUMN "from_auction" BOOLEAN NOT NULL DEFAULT false;
