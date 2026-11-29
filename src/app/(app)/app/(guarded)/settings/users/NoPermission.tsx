import { Banner } from "@/ui/Banner";
import { PageHead } from "../../PageHead";

export function NoPermission() {
  return (
    <>
      <PageHead backHref="/app/settings" title="ผู้ใช้และสิทธิ์" description="ตั้งชื่อสั้นสำหรับเข้าสู่ระบบ แล้วกำหนดบทบาทของแต่ละคน" />
      <Banner tone="error">คุณไม่มีสิทธิ์จัดการผู้ใช้ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ</Banner>
    </>
  );
}
