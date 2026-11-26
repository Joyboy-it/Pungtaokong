/**
 * ย้ายโฟกัสไปช่องแรกที่ไม่ผ่านการตรวจ (MASTER.md: แบบฟอร์ม)
 * หน่วงเล็กน้อยให้ React วาดข้อความผิดพลาดและ aria-invalid เสร็จก่อน
 */
export function focusFirstInvalidSoon(container: HTMLElement | null): void {
  setTimeout(() => {
    container?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, 0);
}
