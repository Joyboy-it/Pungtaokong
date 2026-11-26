import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { can } from "@/modules/identity";
import type { Permission } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../guard";
import styles from "./settings.module.css";

const SECTIONS: { href: string; title: string; description: string; permission: Permission }[] = [
  { href: "/app/settings/users", title: "ผู้ใช้และสิทธิ์", description: "เพิ่มผู้ใช้ กำหนดบทบาท และตั้งรหัสผ่านใหม่", permission: "users.manage" },
  { href: "/app/settings/categories", title: "หมวดหมู่", description: "หมวดรายรับและรายจ่าย และบัญชีที่ผูกกัน", permission: "settings.manage" },
  { href: "/app/settings/limits", title: "วงเงินอนุมัติ", description: "ช่วงยอดเงินและจำนวนผู้อนุมัติที่ต้องมี", permission: "settings.manage" },
  { href: "/app/settings/accounts", title: "ผังบัญชี", description: "รายชื่อบัญชีที่ใช้จัดประเภทรายการ", permission: "chart.manage" },
];

export default async function SettingsHomePage() {
  const actor = await requirePageActor();
  const sections = SECTIONS.filter((section) => can(actor, section.permission));

  return (
    <>
      <h1>ตั้งค่า</h1>
      {sections.length === 0 ? (
        <Banner tone="error">คุณไม่มีสิทธิ์ใช้งานส่วนตั้งค่า หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      ) : (
        <ul className={styles.list}>
          {sections.map((section) => (
            <li key={section.href}>
              <Link href={section.href} className={styles.card}>
                <span className={styles.text}>
                  <strong>{section.title}</strong>
                  <span className={styles.description}>{section.description}</span>
                </span>
                <ChevronRight size={28} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
