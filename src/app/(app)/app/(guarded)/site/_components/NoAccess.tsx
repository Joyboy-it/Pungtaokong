import { Banner } from "@/ui/Banner";
import { PageHead } from "../../PageHead";

/** แสดงเมื่อผู้ใช้ไม่มีสิทธิ์เนื้อหาเว็บ (ตรวจฝั่งเซิร์ฟเวอร์ทุกหน้า ไม่พึ่งเมนู) */
export function NoAccess({ backHref = "/app", title = "เนื้อหาเว็บไซต์" }: { backHref?: string; title?: string }) {
  return (
    <>
      <PageHead backHref={backHref} title={title} />
      <Banner tone="error">คุณไม่มีสิทธิ์จัดการเนื้อหาเว็บไซต์ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ</Banner>
    </>
  );
}
