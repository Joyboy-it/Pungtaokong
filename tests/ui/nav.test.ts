import { describe, expect, it } from "vitest";
import { navItemsFor } from "@/app/(app)/app/nav";
import type { Role } from "@/modules/identity";

const ALL_ROLES: Role[] = ["maker", "checker", "approver", "finance_admin", "board", "system_admin"];

describe("navItemsFor", () => {
  it("shows the users link only with users.manage", () => {
    for (const role of ALL_ROLES) {
      const labels = navItemsFor({ id: "u", roles: [role], approverTier: 1 }).map((i) => i.label);
      expect(labels.includes("ผู้ใช้และสิทธิ์")).toBe(role === "system_admin");
    }
  });

  it("always includes the overview and the account page, first and last", () => {
    const items = navItemsFor({ id: "u", roles: [] });
    expect(items[0]).toMatchObject({ href: "/app", label: "ภาพรวม" });
    expect(items.at(-1)).toMatchObject({ href: "/app/account/security", label: "บัญชีของฉัน" });
  });

  it("never returns more than 5 items, even for every role at once", () => {
    expect(navItemsFor({ id: "u", roles: ALL_ROLES, approverTier: 1 }).length).toBeLessThanOrEqual(5);
  });
});
