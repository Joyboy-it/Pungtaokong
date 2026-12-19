-- อนุญาตราคา 0 บาทต่อรายการสินค้าในยอดขายประมูล (เช่น ของแถมที่ติดไปกับบิล)
-- ยอดรวมทั้งบิลยังคงต้องมากกว่า 0 (ตรวจในโดเมนก่อนส่งตรวจ/ลงบัญชี และตรวจด้วย journal_lines_one_side_check)
ALTER TABLE "auction_sale_items" DROP CONSTRAINT "auction_sale_items_price_check";

ALTER TABLE "auction_sale_items" ADD CONSTRAINT "auction_sale_items_price_check"
  CHECK ("price" >= 0);
