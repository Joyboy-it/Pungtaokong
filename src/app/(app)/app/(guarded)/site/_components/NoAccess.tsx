import { Lock } from "lucide-react";
import { Banner } from "@/ui/Banner";
import { SitePageHeader } from "./SitePageHeader";
import styles from "../site.module.css";

/** แสดงเมื่อผู้ใช้ไม่มีสิทธิ์เนื้อหาเว็บ (ตรวจฝั่งเซิร์ฟเวอร์ทุกหน้า ไม่พึ่งเมนู) */
export function NoAccess({ backHref = "/app", title = "เนื้อหาเว็บไซต์" }: { backHref?: string; title?: string }) {
  return (
    <div className={styles.noAccessCard}>
      <SitePageHeader backHref={backHref} title={title} icon={Lock} tone="brand" />
      <Banner tone="error">คุณไม่มีสิทธิ์จัดการเนื้อหาเว็บไซต์ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ</Banner>
    </div>
  );
}
