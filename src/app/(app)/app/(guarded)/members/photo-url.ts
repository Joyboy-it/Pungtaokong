/** ลิงก์รูปสมาชิก (เลขรุ่นเปลี่ยนเมื่อเปลี่ยนรูป) ว่างเมื่อไม่มีรูป */
export const memberPhotoUrl = (id: string, version: string | null): string | null =>
  version ? `/app/members/photo/${id}?v=${encodeURIComponent(version)}` : null;

/** ลิงก์สำหรับอัปโหลด/ลบรูป (ไม่มีเลขรุ่น) */
export const memberPhotoEndpoint = (id: string): string => `/app/members/photo/${id}`;
