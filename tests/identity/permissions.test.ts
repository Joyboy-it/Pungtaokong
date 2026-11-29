import { describe, expect, it } from "vitest";
import { can } from "@/modules/identity";
import type { Actor, Permission, Role } from "@/modules/identity";

const ALL_PERMISSIONS: Permission[] = [
  "record.create",
  "record.review",
  "record.approve",
  "record.post",
  "report.view",
  "report.view.limited",
  "audit.view",
  "settings.manage",
  "users.manage",
  "chart.manage",
  "treasury.manage",
  "account.view_full_number",
  "content.manage",
  "content.publish",
];

// ตารางคาดหวังเขียนเป็นค่าคงที่ตามข้อ 7 ของ docs/design/phase-1-design.md
const EXPECTED: Record<Role, Permission[]> = {
  maker: ["record.create", "record.post", "report.view.limited"],
  checker: ["record.review", "report.view"],
  approver: ["report.view"],
  finance_admin: [
    "record.post",
    "report.view",
    "chart.manage",
    "treasury.manage",
    "account.view_full_number",
  ],
  board: ["report.view", "audit.view"],
  system_admin: ["users.manage", "settings.manage"],
  content_editor: ["content.manage"],
  content_publisher: ["content.publish"],
};

const actorWith = (...roles: Role[]): Actor => ({ id: "u1", roles });

describe("can", () => {
  for (const [role, granted] of Object.entries(EXPECTED) as [Role, Permission[]][]) {
    for (const permission of ALL_PERMISSIONS) {
      const expected = granted.includes(permission);
      it(`${role} ${expected ? "can" : "cannot"} ${permission}`, () => {
        expect(can(actorWith(role), permission)).toBe(expected);
      });
    }
  }

  it("system_admin alone cannot create, review, approve or post", () => {
    const admin = actorWith("system_admin");
    expect(can(admin, "record.create")).toBe(false);
    expect(can(admin, "record.review")).toBe(false);
    expect(can(admin, "record.approve")).toBe(false);
    expect(can(admin, "record.post")).toBe(false);
  });

  it("content roles cannot touch financial records or manage users", () => {
    const both = actorWith("content_editor", "content_publisher");
    expect(can(both, "content.manage")).toBe(true);
    expect(can(both, "content.publish")).toBe(true);
    expect(can(both, "record.create")).toBe(false);
    expect(can(both, "record.post")).toBe(false);
    expect(can(both, "users.manage")).toBe(false);
  });

  it("system_admin has no content permissions by position", () => {
    const admin = actorWith("system_admin");
    expect(can(admin, "content.manage")).toBe(false);
    expect(can(admin, "content.publish")).toBe(false);
  });

  it("an actor with several roles gets the union of permissions", () => {
    const both = actorWith("maker", "checker");
    expect(can(both, "record.create")).toBe(true);
    expect(can(both, "record.review")).toBe(true);
    expect(can(both, "record.approve")).toBe(false);
  });

  it("an actor with no roles has no permissions", () => {
    for (const permission of ALL_PERMISSIONS) {
      expect(can(actorWith(), permission)).toBe(false);
    }
  });
});

