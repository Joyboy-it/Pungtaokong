import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

// เทสนี้เข้าสู่ระบบผ่าน Better Auth จริง (commit จริง) จึงปิด audit เหตุการณ์บัญชี ไม่ให้ทิ้งแถวถาวรใน audit_log (append-only)
vi.mock("@/modules/identity/internal/auth-audit", async () => {
  const { createAuthMiddleware } = await import("better-auth/api");
  return { authAuditHook: createAuthMiddleware(async () => undefined) };
});

import { prisma } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { assignRoles, resolveActor } from "@/modules/identity";
import type { Actor, Role } from "@/modules/identity";
import { auth, requireActor, requireSession } from "@/modules/identity/server";
import { disconnect, withRollback } from "../helpers/db";

const EMAIL_SUFFIX = "@identity-test.invalid";
const PASSWORD = "test-password-12345";

/** ผู้ใช้ทดสอบถูกสร้างผ่าน Better Auth (commit จริง) แล้วลบทิ้งใน afterAll */
const createdUserIds: string[] = [];

/** การสมัครเองปิดอยู่ (ผู้ดูแลระบบสร้างบัญชีเท่านั้น) จึงสร้างผู้ใช้ทดสอบตรงผ่านฐานข้อมูล */
async function createUser(): Promise<string> {
  const context = await auth.$context;
  const user = await prisma.user.create({
    data: { name: "ทดสอบ", email: `${randomUUID()}${EMAIL_SUFFIX}`, emailVerified: true },
  });
  await prisma.authAccount.create({
    data: {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await context.password.hash(PASSWORD),
    },
  });
  createdUserIds.push(user.id);
  return user.id;
}

afterAll(async () => {
  await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_SUFFIX } } });
  await disconnect();
});

const admin = (id: string): Actor => ({ id, roles: ["system_admin"] });

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "IdentityError", code });
}

describe("assignRoles", () => {
  it("system_admin can assign roles and the change is audited", async () => {
    const adminId = await createUser();
    const targetId = await createUser();
    await withRollback(async (tx) => {
      await assignRoles(
        tx,
        admin(adminId),
        targetId,
        [{ role: "maker" }, { role: "approver", approverTier: 2 }],
        "เริ่มงาน",
      );
      const actor = await resolveActor(tx, targetId);
      expect([...actor.roles].sort()).toEqual(["approver", "maker"]);
      expect(actor.approverTier).toBe(2);

      const rows = await listAudit(tx, { entityType: "user", entityId: targetId });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actorId: adminId, action: "assign_roles", reason: "เริ่มงาน" });
      expect(rows[0]?.before).toEqual({ roles: [] });
      expect(rows[0]?.after).toEqual({
        roles: [
          { role: "approver", approverTier: 2 },
          { role: "maker", approverTier: null },
        ],
      });
    });
  });

  it("replaces the previous role set", async () => {
    const adminId = await createUser();
    const targetId = await createUser();
    await withRollback(async (tx) => {
      await assignRoles(tx, admin(adminId), targetId, [{ role: "maker" }], "ตั้งต้น");
      await assignRoles(tx, admin(adminId), targetId, [{ role: "checker" }], "เปลี่ยนหน้าที่");
      const actor = await resolveActor(tx, targetId);
      expect(actor.roles).toEqual(["checker"]);
      const rows = await listAudit(tx, { entityType: "user", entityId: targetId });
      expect(rows).toHaveLength(2);
    });
  });

  it("a non system_admin gets FORBIDDEN", async () => {
    const byId = await createUser();
    const targetId = await createUser();
    const others: Role[] = ["maker", "checker", "approver", "finance_admin", "board"];
    for (const role of others) {
      await withRollback(async (tx) => {
        await expectCode(
          assignRoles(tx, { id: byId, roles: [role], approverTier: 1 }, targetId, [{ role: "maker" }], "x"),
          "FORBIDDEN",
        );
      });
    }
  });

  it("system_admin cannot grant themselves maker, checker or approver (SELF_GRANT)", async () => {
    const adminId = await createUser();
    for (const roles of [
      [{ role: "maker" as const }],
      [{ role: "checker" as const }],
      [{ role: "approver" as const, approverTier: 1 }],
      [{ role: "system_admin" as const }, { role: "maker" as const }],
    ]) {
      await withRollback(async (tx) => {
        await expectCode(assignRoles(tx, admin(adminId), adminId, roles, "ให้ตัวเอง"), "SELF_GRANT");
      });
    }
  });

  it("system_admin may keep their own system_admin role", async () => {
    const adminId = await createUser();
    await withRollback(async (tx) => {
      await assignRoles(tx, admin(adminId), adminId, [{ role: "system_admin" }], "ยืนยันบทบาท");
      expect((await resolveActor(tx, adminId)).roles).toEqual(["system_admin"]);
    });
  });

  it("approver role requires approverTier >= 1 (TIER_REQUIRED)", async () => {
    const adminId = await createUser();
    const targetId = await createUser();
    for (const approverTier of [undefined, 0, -1, 1.5]) {
      await withRollback(async (tx) => {
        await expectCode(
          assignRoles(tx, admin(adminId), targetId, [{ role: "approver", approverTier }], "x"),
          "TIER_REQUIRED",
        );
      });
    }
  });

  it("rejects the same role listed twice (DUPLICATE_ROLE)", async () => {
    const adminId = await createUser();
    const targetId = await createUser();
    await withRollback(async (tx) => {
      await expectCode(
        assignRoles(tx, admin(adminId), targetId, [{ role: "maker" }, { role: "maker" }], "x"),
        "DUPLICATE_ROLE",
      );
    });
  });

  it("requires a reason", async () => {
    const adminId = await createUser();
    const targetId = await createUser();
    await withRollback(async (tx) => {
      await expectCode(assignRoles(tx, admin(adminId), targetId, [{ role: "maker" }], "   "), "REASON_REQUIRED");
    });
  });

  it("fails for an unknown user", async () => {
    const adminId = await createUser();
    await withRollback(async (tx) => {
      await expectCode(assignRoles(tx, admin(adminId), randomUUID(), [{ role: "maker" }], "x"), "USER_NOT_FOUND");
    });
  });

  it("cannot remove system_admin from the last administrator (LAST_ADMIN) but can once another exists", async () => {
    const actingId = await createUser();
    const lastId = await createUser();
    const otherId = await createUser();
    await withRollback(async (tx) => {
      // จำลองฐานที่มีผู้ดูแลระบบคนเดียว (ย้อนกลับท้ายเทส)
      await tx.userRole.deleteMany({ where: { role: "system_admin" } });
      await tx.userRole.create({ data: { userId: lastId, role: "system_admin" } });

      await expectCode(
        assignRoles(tx, admin(actingId), lastId, [{ role: "board" }], "ถอดสิทธิ์"),
        "LAST_ADMIN",
      );
      expect((await resolveActor(tx, lastId)).roles).toEqual(["system_admin"]);

      await tx.userRole.create({ data: { userId: otherId, role: "system_admin" } });
      await assignRoles(tx, admin(actingId), lastId, [{ role: "board" }], "ถอดสิทธิ์");
      expect((await resolveActor(tx, lastId)).roles).toEqual(["board"]);
    });
  });

  it("the database rejects an approver without a tier", async () => {
    const targetId = await createUser();
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO user_roles (id, user_id, role) VALUES (gen_random_uuid(), '${targetId}', 'approver')`,
        );
      }),
    ).rejects.toThrow();
  });
});

describe("resolveActor", () => {
  it("returns no roles and no tier for a user without roles", async () => {
    const userId = await createUser();
    await withRollback(async (tx) => {
      expect(await resolveActor(tx, userId)).toEqual({ id: userId, roles: [] });
    });
  });
});

describe("sign-up", () => {
  it("is closed to the public: accounts are created by an administrator", async () => {
    const email = `${randomUUID()}${EMAIL_SUFFIX}`;
    await expect(
      auth.api.signUpEmail({ body: { name: "คนนอก", email, password: PASSWORD } }),
    ).rejects.toThrow();
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });
});

describe("requireActor", () => {
  async function signIn(userId: string): Promise<Headers> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const { headers } = await auth.api.signInEmail({
      body: { email: user.email, password: PASSWORD },
      returnHeaders: true,
    });
    const cookie = headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return new Headers({ cookie });
  }

  async function giveRoles(userId: string, roles: { role: Role; approverTier?: number }[]) {
    await prisma.userRole.createMany({
      data: roles.map((r) => ({ userId, role: r.role, approverTier: r.approverTier ?? null })),
    });
  }

  it("rejects a request without a session (UNAUTHENTICATED)", async () => {
    await expectCode(requireActor(new Headers()), "UNAUTHENTICATED");
  });

  it("returns the actor for a signed-in maker", async () => {
    const userId = await createUser();
    await giveRoles(userId, [{ role: "maker" }]);
    const actor = await requireActor(await signIn(userId));
    expect(actor).toEqual({ id: userId, roles: ["maker"] });
  });

  it("requires 2FA for approver and system_admin (TWO_FACTOR_REQUIRED)", async () => {
    const approverId = await createUser();
    await giveRoles(approverId, [{ role: "approver", approverTier: 1 }]);
    const approverHeaders = await signIn(approverId);
    await expectCode(requireActor(approverHeaders), "TWO_FACTOR_REQUIRED");

    const adminId = await createUser();
    await giveRoles(adminId, [{ role: "system_admin" }]);
    await expectCode(requireActor(await signIn(adminId)), "TWO_FACTOR_REQUIRED");

    // เปิด TOTP แล้ว (หลังเข้าสู่ระบบ เพื่อให้มี session) จึงผ่าน
    await prisma.user.update({ where: { id: approverId }, data: { twoFactorEnabled: true } });
    const actor = await requireActor(approverHeaders);
    expect(actor).toEqual({ id: approverId, roles: ["approver"], approverTier: 1 });
  });
});

describe("requireSession", () => {
  it("throws UNAUTHENTICATED without a cookie", async () => {
    await expectCode(requireSession(new Headers()), "UNAUTHENTICATED");
  });

  it("returns the actor and twoFactorEnabled for an approver without TOTP while requireActor still refuses", async () => {
    const approverId = await createUser();
    await prisma.userRole.create({ data: { userId: approverId, role: "approver", approverTier: 1 } });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: approverId } });
    const { headers } = await auth.api.signInEmail({
      body: { email: user.email, password: PASSWORD },
      returnHeaders: true,
    });
    const cookies = new Headers({
      cookie: headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; "),
    });

    const session = await requireSession(cookies);
    expect(session).toEqual({
      actor: { id: approverId, roles: ["approver"], approverTier: 1 },
      name: user.name,
      email: user.email,
      twoFactorEnabled: false,
    });
    await expectCode(requireActor(cookies), "TWO_FACTOR_REQUIRED");
  });
});