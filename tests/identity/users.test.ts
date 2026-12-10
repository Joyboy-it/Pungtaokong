import { randomUUID } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { bootstrapAdmin, createUser, listUsers, resetPassword, setUsername } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };
const MAKER: Actor = { id: randomUUID(), roles: ["maker"] };
const PASSWORD = "correct-horse-battery";

const newEmail = (prefix = "user") => `${prefix}-${randomUUID()}@users-test.invalid`;

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "IdentityError", code });
}

async function storedHash(tx: Tx, userId: string): Promise<string> {
  const account = await tx.authAccount.findFirstOrThrow({ where: { userId, providerId: "credential" } });
  return account.password as string;
}

describe("createUser", () => {
  it("stores a credential the sign-in code accepts, normalizes the email and marks it verified", async () => {
    await withRollback(async (tx) => {
      const email = newEmail("Mixed.Case");
      const { userId } = await createUser(tx, ADMIN, { name: "สมชาย", email: `  ${email.toUpperCase()}  `, password: PASSWORD });

      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      expect(user.email).toBe(email.toLowerCase());
      expect(user.emailVerified).toBe(true);
      expect(user.name).toBe("สมชาย");
      expect(user.username).toBeTruthy();
      expect(user.username).not.toContain("@");

      const hash = await storedHash(tx, userId);
      expect(hash).not.toContain(PASSWORD);
      expect(await verifyPassword({ hash, password: PASSWORD })).toBe(true);
      expect(await verifyPassword({ hash, password: "wrong-password-1" })).toBe(false);
    });
  });

  it("audits the creation without the password", async () => {
    await withRollback(async (tx) => {
      const { userId } = await createUser(tx, ADMIN, { name: "สมหญิง", email: newEmail(), password: PASSWORD });
      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actorId: ADMIN.id, action: "create" });
      expect(JSON.stringify(rows[0])).not.toContain(PASSWORD);
    });
  });

  it("a non system_admin gets FORBIDDEN", async () => {
    await withRollback(async (tx) => {
      await expectCode(createUser(tx, MAKER, { name: "x", email: newEmail(), password: PASSWORD }), "FORBIDDEN");
    });
  });

  it("the same email in a different case fails with EMAIL_TAKEN", async () => {
    await withRollback(async (tx) => {
      const email = newEmail("dup");
      await createUser(tx, ADMIN, { name: "คนแรก", email, password: PASSWORD });
      await expectCode(
        createUser(tx, ADMIN, { name: "คนที่สอง", email: email.toUpperCase(), password: PASSWORD }),
        "EMAIL_TAKEN",
      );
    });
  });

  it("a password shorter than 10 characters fails with WEAK_PASSWORD and a malformed email with INVALID_EMAIL", async () => {
    await withRollback(async (tx) => {
      await expectCode(createUser(tx, ADMIN, { name: "x", email: newEmail(), password: "123456789" }), "WEAK_PASSWORD");
      for (const email of ["", "no-at-sign", "a@b", "a b@c.d", "@x.com"]) {
        await expectCode(createUser(tx, ADMIN, { name: "x", email, password: PASSWORD }), "INVALID_EMAIL");
      }
    });
  });

  it("leaves nothing behind when validation fails", async () => {
    await withRollback(async (tx) => {
      const before = await tx.user.count();
      await expectCode(createUser(tx, ADMIN, { name: "x", email: newEmail(), password: "short" }), "WEAK_PASSWORD");
      expect(await tx.user.count()).toBe(before);
    });
  });
});

describe("username", () => {
  it("stores a chosen name in lowercase and rejects a duplicate or an unusable one", async () => {
    await withRollback(async (tx) => {
      const stem = randomUUID().replace(/-/g, "").slice(0, 10);
      const { userId } = await createUser(tx, ADMIN, {
        name: "สมชาย",
        email: newEmail("named"),
        password: PASSWORD,
        username: `  U${stem}  `,
      });
      expect((await tx.user.findUniqueOrThrow({ where: { id: userId } })).username).toBe(`u${stem}`);

      await expectCode(
        createUser(tx, ADMIN, { name: "คนที่สอง", email: newEmail(), password: PASSWORD, username: `U${stem}` }),
        "USERNAME_TAKEN",
      );
      await expectCode(
        createUser(tx, ADMIN, { name: "คนที่สาม", email: newEmail(), password: PASSWORD, username: "สมชาย" }),
        "INVALID_USERNAME",
      );
    });
  });

  it("setUsername audits the new name and does not touch the password", async () => {
    await withRollback(async (tx) => {
      const stem = randomUUID().replace(/-/g, "").slice(0, 10);
      const { userId } = await createUser(tx, ADMIN, { name: "สมหญิง", email: newEmail(), password: PASSWORD, username: `a${stem}` });
      const before = await storedHash(tx, userId);
      await setUsername(tx, ADMIN, userId, `b${stem}`, "เปลี่ยนเป็นชื่อที่พิมพ์สั้นลง");

      expect((await tx.user.findUniqueOrThrow({ where: { id: userId } })).username).toBe(`b${stem}`);
      expect(await storedHash(tx, userId)).toBe(before);
      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      const change = rows.find((row) => row.action === "set_username");
      expect(change).toMatchObject({
        actorId: ADMIN.id,
        reason: "เปลี่ยนเป็นชื่อที่พิมพ์สั้นลง",
        before: { username: `a${stem}` },
        after: { username: `b${stem}` },
      });
      expect(JSON.stringify(change)).not.toContain(PASSWORD);

      await expectCode(setUsername(tx, MAKER, userId, "othername", "ไม่มีสิทธิ์"), "FORBIDDEN");
      await expectCode(setUsername(tx, ADMIN, userId, "another", "   "), "REASON_REQUIRED");
    });
  });
});

describe("listUsers", () => {
  it("returns roles and requires users.manage", async () => {
    await withRollback(async (tx) => {
      const { userId } = await createUser(tx, ADMIN, { name: "กขค", email: newEmail(), password: PASSWORD });
      await tx.userRole.create({ data: { userId, role: "approver", approverTier: 2 } });
      await tx.userRole.create({ data: { userId, role: "maker" } });

      const users = await listUsers(tx, ADMIN);
      const found = users.find((u) => u.id === userId);
      expect(found).toMatchObject({ name: "กขค" });
      expect(found?.roles).toEqual([
        { role: "approver", approverTier: 2 },
        { role: "maker", approverTier: null },
      ]);

      await expectCode(listUsers(tx, MAKER), "FORBIDDEN");
    });
  });
});

describe("resetPassword", () => {
  it("replaces the credential, removes the user's sessions and audits without the password", async () => {
    await withRollback(async (tx) => {
      const { userId } = await createUser(tx, ADMIN, { name: "ลืมรหัส", email: newEmail(), password: PASSWORD });
      await tx.session.create({
        data: { userId, token: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
      });

      const newPassword = "another-long-password";
      await resetPassword(tx, ADMIN, userId, newPassword, "ผู้ใช้ลืมรหัสผ่าน");

      const hash = await storedHash(tx, userId);
      expect(await verifyPassword({ hash, password: newPassword })).toBe(true);
      expect(await verifyPassword({ hash, password: PASSWORD })).toBe(false);
      expect(await tx.session.count({ where: { userId } })).toBe(0);

      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      expect(rows.map((r) => r.action)).toEqual(["create", "reset_password"]);
      expect(rows[1]?.reason).toBe("ผู้ใช้ลืมรหัสผ่าน");
      expect(JSON.stringify(rows)).not.toContain(newPassword);
    });
  });

  it("leaves a LINE link in place while replacing the password and dropping sessions", async () => {
    await withRollback(async (tx) => {
      const { userId } = await createUser(tx, ADMIN, { name: "มีไลน์", email: newEmail(), password: PASSWORD });
      const lineUserId = "U-kept-line-id";
      await tx.authAccount.create({ data: { userId, accountId: lineUserId, providerId: "line" } });
      await tx.session.create({
        data: { userId, token: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
      });

      await resetPassword(tx, ADMIN, userId, "another-long-password", "ลืมรหัส แต่ LINE ยังอยู่");

      expect(await tx.authAccount.count({ where: { userId, providerId: "line", accountId: lineUserId } })).toBe(1);
      expect(await tx.session.count({ where: { userId } })).toBe(0);
      const listed = await listUsers(tx, ADMIN);
      const found = listed.find((user) => user.id === userId);
      expect(found?.lineLinked).toBe(true);
      expect(JSON.stringify(found)).not.toContain(lineUserId);
      expect(Object.keys(found ?? {})).not.toContain("lineUserId");
    });
  });

  it("validates permission, reason, password strength and the user", async () => {
    await withRollback(async (tx) => {
      const { userId } = await createUser(tx, ADMIN, { name: "x", email: newEmail(), password: PASSWORD });
      await expectCode(resetPassword(tx, MAKER, userId, "another-long-password", "x"), "FORBIDDEN");
      await expectCode(resetPassword(tx, ADMIN, userId, "another-long-password", "  "), "REASON_REQUIRED");
      await expectCode(resetPassword(tx, ADMIN, userId, "short", "x"), "WEAK_PASSWORD");
      await expectCode(resetPassword(tx, ADMIN, randomUUID(), "another-long-password", "x"), "USER_NOT_FOUND");
    });
  });
});

describe("bootstrapAdmin", () => {
  it("creates the first system_admin once and then refuses", async () => {
    await withRollback(async (tx) => {
      // จำลองฐานที่ยังไม่มีผู้ดูแลระบบ (ย้อนกลับท้ายเทส)
      await tx.userRole.deleteMany({ where: { role: "system_admin" } });

      const { userId } = await bootstrapAdmin(tx, { name: "ผู้ดูแล", email: newEmail("admin"), password: PASSWORD });
      const roles = await tx.userRole.findMany({ where: { userId } });
      expect(roles.map((r) => r.role)).toEqual(["system_admin"]);
      expect(await verifyPassword({ hash: await storedHash(tx, userId), password: PASSWORD })).toBe(true);

      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      expect(rows.map((r) => r.action)).toEqual(["bootstrap_admin"]);
      expect(rows[0]?.actorId).toBeNull();

      await expectCode(
        bootstrapAdmin(tx, { name: "คนที่สอง", email: newEmail("admin"), password: PASSWORD }),
        "ALREADY_BOOTSTRAPPED",
      );
    });
  });

  it("validates the password and the email like createUser", async () => {
    await withRollback(async (tx) => {
      await tx.userRole.deleteMany({ where: { role: "system_admin" } });
      await expectCode(bootstrapAdmin(tx, { name: "x", email: newEmail(), password: "short" }), "WEAK_PASSWORD");
      await expectCode(bootstrapAdmin(tx, { name: "x", email: "nope", password: PASSWORD }), "INVALID_EMAIL");
    });
  });
});
