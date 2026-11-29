-- จำนวนและราคาต่อหน่วยของบรรทัดรายจ่าย
-- ไม่ UPDATE แถวเก่า: trigger expense_lines_protect ห้ามแก้บรรทัดของรายจ่ายที่จ่ายแล้ว
-- แถวเก่าจึงได้ quantity = 1 จากค่าเริ่มต้น และ unit_price = NULL (ชั้นอ่านถือว่าเท่ายอดบรรทัด)
ALTER TABLE "expense_lines"
  ADD COLUMN "quantity" DECIMAL(12,3) NOT NULL DEFAULT 1,
  ADD COLUMN "unit_price" DECIMAL(18,2);

-- แถวใหม่ต้องมี amount = round(quantity * unit_price, 2)
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_unit_check"
  CHECK (
    "quantity" > 0
    AND ("unit_price" IS NULL OR ("unit_price" > 0 AND "amount" = round("quantity" * "unit_price", 2)))
  );
