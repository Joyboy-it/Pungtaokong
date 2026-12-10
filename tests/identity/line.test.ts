import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import { createUser } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { consumeLineLinkGrant, lineLinked, prepareLineLink, unlinkLine } from "@/modules/identity";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };
const MAKER: Actor = { id: randomUUID(), roles: ["maker"] };
const PASSWORD = "correct-horse-battery";
const LINE_USER_ID = "U" + "line-user-id-fixed";

const newEmail = () => `line-${randomUUID()}@line-test.invalid`;

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "IdentityError", code });
}

async function staff(tx: Parameters<typeof createUser>[0]) {
  return createUser(tx, ADMIN, { name: "เจ้าหน้าที่", email: newEmail(), password: PASSWORD });
}

describe("prepareLineLink", () => {
  it("writes a one-use grant that expires within five minutes when the password is right", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      const before = Date.now();
      await prepareLineLink(tx, userId, PASSWORD);
      const grant = await tx.verification.findFirstOrThrow({ where: { identifier: `line-link:${userId}` } });
      const ttl = grant.expiresAt.getTime() - before;
      expect(grant.value).toMatch(/^[0-9a-f-]{36}$/i);
      expect(ttl).toBeGreaterThan(4 * 60 * 1000);
      expect(ttl).toBeLessThanOrEqual(5 * 60 * 1000 + 1000);
    });
  });

  it("rejects a wrong password or a missing credential and writes no grant", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      await expectCode(prepareLineLink(tx, userId, "wrong-password-1"), "WRONG_PASSWORD");
      expect(await tx.verification.count({ where: { identifier: `line-link:${userId}` } })).toBe(0);

      await tx.authAccount.deleteMany({ where: { userId, providerId: "credential" } });
      await expectCode(prepareLineLink(tx, userId, PASSWORD), "WRONG_PASSWORD");
      expect(await tx.verification.count({ where: { identifier: `line-link:${userId}` } })).toBe(0);
    });
  });

  it("refuses a second link and leaves the previous grant untouched", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      await tx.verification.create({
        data: { identifier: `line-link:${userId}`, value: "old-grant", expiresAt: new Date(Date.now() + 60_000) },
      });
      await tx.authAccount.create({
        data: { userId, accountId: LINE_USER_ID, providerId: "line", accessToken: "should-stay-out-of-audit" },
      });
      await expectCode(prepareLineLink(tx, userId, PASSWORD), "LINE_ALREADY_LINKED");
      const grant = await tx.verification.findFirstOrThrow({ where: { identifier: `line-link:${userId}` } });
      expect(grant.value).toBe("old-grant");
    });
  });
});

describe("consumeLineLinkGrant", () => {
  it("accepts the grant once and rejects a second use or an expired row", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      await prepareLineLink(tx, userId, PASSWORD);
      await consumeLineLinkGrant(tx, userId);
      await expectCode(consumeLineLinkGrant(tx, userId), "LINE_LINK_EXPIRED");

      await tx.verification.create({
        data: { identifier: `line-link:${userId}`, value: randomUUID(), expiresAt: new Date(Date.now() - 1000) },
      });
      await expectCode(consumeLineLinkGrant(tx, userId), "LINE_LINK_EXPIRED");
    });
  });
});

describe("unlinkLine", () => {
  it("rejects the wrong actor, a blank reason, a missing user, and a user who is not linked", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      await expectCode(unlinkLine(tx, MAKER, userId, "ออก"), "FORBIDDEN");
      await expectCode(unlinkLine(tx, ADMIN, userId, "  "), "REASON_REQUIRED");
      await expectCode(unlinkLine(tx, ADMIN, randomUUID(), "ออก"), "USER_NOT_FOUND");
      await expectCode(unlinkLine(tx, ADMIN, userId, "ออก"), "LINE_NOT_LINKED");
    });
  });

  it("removes the LINE row and sessions, keeps the password, and audits the LINE user id", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      await tx.authAccount.create({
        data: {
          userId,
          accountId: LINE_USER_ID,
          providerId: "line",
          accessToken: "access-secret",
          refreshToken: "refresh-secret",
          idToken: "id-secret",
        },
      });
      await tx.session.create({
        data: { userId, token: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
      });

      await unlinkLine(tx, ADMIN, userId, "พ้นสภาพ");

      expect(await tx.authAccount.count({ where: { userId, providerId: "line" } })).toBe(0);
      expect(await tx.authAccount.count({ where: { userId, providerId: "credential" } })).toBe(1);
      expect(await tx.session.count({ where: { userId } })).toBe(0);
      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      const unlink = rows.find((row) => row.action === "unlink_line");
      expect(unlink).toMatchObject({
        actorId: ADMIN.id,
        reason: "พ้นสภาพ",
        before: { lineUserId: LINE_USER_ID },
      });
      const dumped = JSON.stringify(unlink);
      expect(dumped).not.toContain("accessToken");
      expect(dumped).not.toContain("refreshToken");
      expect(dumped).not.toContain("idToken");
      expect(dumped).not.toContain("password");
      expect(dumped).not.toContain("access-secret");
    });
  });
});

describe("lineLinked", () => {
  it("is true only when a LINE account row exists", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      expect(await lineLinked(tx, userId)).toBe(false);
      await tx.authAccount.create({ data: { userId, accountId: "other-1", providerId: "other" } });
      expect(await lineLinked(tx, userId)).toBe(false);
      await tx.authAccount.create({ data: { userId, accountId: LINE_USER_ID, providerId: "line" } });
      expect(await lineLinked(tx, userId)).toBe(true);
    });
  });
});
