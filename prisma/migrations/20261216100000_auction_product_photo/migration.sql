-- รูปสินค้าประมูลหนึ่งรูปต่อสินค้า เก็บไฟล์ในที่เก็บไฟล์ (DOCUMENT_STORAGE_DIR) แถวนี้เก็บเพียง key และชนิดไฟล์
ALTER TABLE "auction_products" ADD COLUMN "photo_key" TEXT;
ALTER TABLE "auction_products" ADD COLUMN "photo_mime" TEXT;

-- มีรูปต้องมีทั้ง key และชนิดไฟล์ ไม่มีรูปต้องว่างทั้งคู่ และรับเฉพาะ JPEG/PNG
ALTER TABLE "auction_products"
  ADD CONSTRAINT "auction_products_photo_check"
  CHECK (
    (photo_key IS NULL AND photo_mime IS NULL)
    OR (photo_key IS NOT NULL AND photo_mime IN ('image/jpeg', 'image/png'))
  );
