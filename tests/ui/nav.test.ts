import { describe, expect, it } from "vitest";
import { navItemsFor } from "@/app/(app)/app/nav";
import type { Role } from "@/modules/identity";

const ALL_ROLES: Role[] = ["maker", "checker", "approver", "finance_admin", "board", "system_admin"];

describe("navItemsFor", () => {
  it("shows the settings link only to roles that manage users, settings or the chart of accounts", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      const hasSettings = role === "system_admin" || role === "finance_admin";
      expect(items.some((i) => i.href === "/app/settings" && i.labelKey === "nav.settings" && i.icon === "settings")).toBe(
        hasSettings,
      );
      expect(items.some((i) => i.labelKey === "nav.users")).toBe(false);
    }
  });

  it("shows เงิน to finance_admin, maker and board, but not to system_admin alone", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      const shown = role === "finance_admin" || role === "maker" || role === "board" || role === "checker" || role === "approver";
      expect(items.some((i) => i.href === "/app/treasury" && i.labelKey === "nav.treasury" && i.icon === "treasury")).toBe(shown);
    }
  });

  it("always includes the overview and the account page, first and last", () => {
    const items = navItemsFor({ id: "u", roles: [] });
    expect(items[0]).toMatchObject({ href: "/app", labelKey: "nav.home" });
    expect(items.at(-1)).toMatchObject({ href: "/app/account/security", labelKey: "nav.account" });
  });

  it("shows รายจ่าย to maker, checker, approver, finance_admin and board, but not to system_admin alone", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      expect(items.some((i) => i.href === "/app/expenses" && i.labelKey === "nav.expenses" && i.icon === "expenses")).toBe(
        role !== "system_admin",
      );
    }
  });

  it("shows คิวงาน only to roles that review or approve", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      expect(items.some((i) => i.href === "/app/queue" && i.labelKey === "nav.queue" && i.icon === "queue")).toBe(
        role === "checker" || role === "approver",
      );
    }
  });

  it("shows รายรับ to every role except system_admin alone", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      expect(items.some((i) => i.href === "/app/auction" && i.labelKey === "nav.income" && i.icon === "income")).toBe(
        role !== "system_admin",
      );
    }
  });

  /** แถบล่างมือถือแสดงเมนูหลักเท่านั้น ตั้งค่ากับบัญชีของฉันอยู่ในเมนูผู้ใช้ข้างชื่อ */
  const barItems = (roles: Role[]) =>
    navItemsFor({ id: "u", roles, approverTier: 1 }).filter((i) => i.icon !== "settings" && i.icon !== "account");

  it("keeps each single role within the 5-item limit of the bottom bar", () => {
    for (const role of ALL_ROLES) {
      expect(barItems([role]).length).toBeLessThanOrEqual(5);
    }
  });

  it("keeps someone who holds every business role within the 5-item limit too", () => {
    expect(barItems(["maker", "checker", "approver", "finance_admin", "board"]).length).toBeLessThanOrEqual(5);
  });
});
