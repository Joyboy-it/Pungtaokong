/** ลิงก์รูปสินค้า (เลขรุ่นเปลี่ยนเมื่อเปลี่ยนรูป) ว่างเมื่อสินค้าไม่มีรูป */
export function productPhotoUrl(id: string, version: string | null): string | null {
  return version ? `/app/auction/products/${id}/photo?v=${encodeURIComponent(version)}` : null;
}

/** ลิงก์สำหรับอัปโหลด/ลบรูป (ไม่มีเลขรุ่น) */
export const productPhotoEndpoint = (id: string): string => `/app/auction/products/${id}/photo`;
