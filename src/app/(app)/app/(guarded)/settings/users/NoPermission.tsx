import { Banner } from "@/ui/Banner";

export function NoPermission() {
  return (
    <>
      <h1>ผู้ใช้และสิทธิ์</h1>
      <Banner tone="error">คุณไม่มีสิทธิ์จัดการผู้ใช้ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ</Banner>
    </>
  );
}
