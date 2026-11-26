import { describe, expect, it } from "vitest";
import { navItemsFor } from "@/app/(app)/app/nav";
import type { Role } from "@/modules/identity";

const ALL_ROLES: Role[] = ["maker", "checker", "approver", "finance_admin", "board", "system_admin"];

describe("navItemsFor", () => {
  it("shows the settings link only to roles that manage users, settings or the chart of accounts", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      const hasSettings = role === "system_admin" || role === "finance_admin";
      expect(items.some((i) => i.href === "/app/settings" && i.label === "ตั้งค่า" && i.icon === "settings")).toBe(
        hasSettings,
      );
      expect(items.some((i) => i.label === "ผู้ใช้และสิทธิ์")).toBe(false);
    }
  });

  it("shows เงิน to finance_admin, maker and board, but not to system_admin alone", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      const shown = role === "finance_admin" || role === "maker" || role === "board" || role === "checker" || role === "approver";
      expect(items.some((i) => i.href === "/app/treasury" && i.label === "เงิน" && i.icon === "treasury")).toBe(shown);
    }
  });

  it("always includes the overview and the account page, first and last", () => {
    const items = navItemsFor({ id: "u", roles: [] });
    expect(items[0]).toMatchObject({ href: "/app", label: "ภาพรวม" });
    expect(items.at(-1)).toMatchObject({ href: "/app/account/security", label: "บัญชีของฉัน" });
  });

  it("shows รายจ่าย to maker, checker, approver, finance_admin and board, but not to system_admin alone", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      expect(items.some((i) => i.href === "/app/expenses" && i.label === "รายจ่าย" && i.icon === "expenses")).toBe(
        role !== "system_admin",
      );
    }
  });

  it("shows คิวงาน only to roles that review or approve", () => {
    for (const role of ALL_ROLES) {
      const items = navItemsFor({ id: "u", roles: [role], approverTier: 1 });
      expect(items.some((i) => i.href === "/app/queue" && i.label === "คิวงาน" && i.icon === "queue")).toBe(
        role === "checker" || role === "approver",
      );
    }
  });

  it("keeps each single role within the 5-item limit of the bottom bar", () => {
    for (const role of ALL_ROLES) {
      expect(navItemsFor({ id: "u", roles: [role], approverTier: 1 }).length).toBeLessThanOrEqual(5);
    }
  });
});
