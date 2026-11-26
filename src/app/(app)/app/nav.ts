import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";

/** ชื่อไอคอนเป็นข้อความ เพราะส่งจาก server ไป client ได้เฉพาะข้อมูลธรรมดา (NavLinks แปลงเป็นไอคอน) */
export type NavIcon = "home" | "users" | "settings" | "account" | "treasury" | "expenses" | "queue";

export type NavItem = { href: string; label: string; icon: NavIcon };

/** เมนูของโมดูลถัดไปเพิ่มในแผนของโมดูลนั้น ไม่แสดงลิงก์ไปหน้าที่ยังไม่มี */
export function navItemsFor(actor: Actor): NavItem[] {
  const items: NavItem[] = [{ href: "/app", label: "ภาพรวม", icon: "home" }];
  if (can(actor, "treasury.manage") || can(actor, "report.view") || can(actor, "record.create")) {
    items.push({ href: "/app/treasury", label: "เงิน", icon: "treasury" });
  }
  if (can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "record.post") || can(actor, "report.view") || can(actor, "audit.view")) {
    items.push({ href: "/app/expenses", label: "รายจ่าย", icon: "expenses" });
  }
  if (can(actor, "record.review") || can(actor, "record.approve")) {
    items.push({ href: "/app/queue", label: "คิวงาน", icon: "queue" });
  }
  if (can(actor, "users.manage") || can(actor, "settings.manage") || can(actor, "chart.manage")) {
    items.push({ href: "/app/settings", label: "ตั้งค่า", icon: "settings" });
  }
  items.push({ href: "/app/account/security", label: "บัญชีของฉัน", icon: "account" });
  return items;
}
