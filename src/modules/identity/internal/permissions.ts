export type Role =
  | "maker"
  | "checker"
  | "approver"
  | "finance_admin"
  | "board"
  | "system_admin";

export type Permission =
  | "record.create"
  | "record.review"
  | "record.approve"
  | "record.post"
  | "report.view"
  | "report.view.limited"
  | "audit.view"
  | "settings.manage"
  | "users.manage"
  | "chart.manage"
  | "treasury.manage"
  | "account.view_full_number";

export type Actor = {
  id: string;
  roles: Role[];
  /** ระดับผู้อนุมัติ (1 = ต่ำสุด) ใช้เมื่อมีบทบาท approver */
  approverTier?: number;
};

const PERMISSIONS_BY_ROLE: Record<Role, readonly Permission[]> = {
  maker: ["record.create", "record.post", "report.view.limited"],
  checker: ["record.review", "report.view"],
  approver: ["record.approve", "report.view"],
  finance_admin: [
    "record.post",
    "report.view",
    "chart.manage",
    "treasury.manage",
    "account.view_full_number",
  ],
  board: ["report.view", "audit.view"],
  // ผู้ดูแลระบบไม่มีสิทธิ์ทำ ตรวจ หรืออนุมัติรายการการเงินโดยตำแหน่ง
  system_admin: ["users.manage", "settings.manage"],
};

export function can(actor: Actor, permission: Permission): boolean {
  return actor.roles.some((role) => PERMISSIONS_BY_ROLE[role].includes(permission));
}

/** ผู้อนุมัติและผู้ดูแลระบบต้องเปิด TOTP (requireActor ตรวจเงื่อนไขนี้; passkey ใช้เข้าได้เพิ่มเติม แต่ไม่ทดแทน TOTP) */
export function requiresTwoFactor(roles: readonly Role[]): boolean {
  return roles.includes("approver") || roles.includes("system_admin");
}
