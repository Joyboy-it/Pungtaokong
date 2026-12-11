import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import { createUser } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import {
  completeLineLinkInvite,
  consumeLineLinkGrant,
  issueLineLinkInvite,
  lineLinked,
  prepareLineLink,
  readLineLinkInvite,
  saveLinePicture,
  unlinkLine,
} from "@/modules/identity";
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
      await tx.user.update({ where: { id: userId }, data: { image: "https://profile.line-scdn.net/old" } });
      await tx.session.create({
        data: { userId, token: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
      });

      await unlinkLine(tx, ADMIN, userId, "พ้นสภาพ");

      expect(await tx.authAccount.count({ where: { userId, providerId: "line" } })).toBe(0);
      expect(await tx.authAccount.count({ where: { userId, providerId: "credential" } })).toBe(1);
      expect(await tx.session.count({ where: { userId } })).toBe(0);
      expect((await tx.user.findUniqueOrThrow({ where: { id: userId } })).image).toBeNull();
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

describe("line link invite", () => {
  it("issues a ten-minute single-use invite and replaces the previous one", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      const before = Date.now();
      const first = await issueLineLinkInvite(tx, ADMIN, userId, "ให้สแกนที่ทำงาน");
      const second = await issueLineLinkInvite(tx, ADMIN, userId, "ลิงก์ใหม่");
      await expectCode(readLineLinkInvite(tx, first.token), "LINE_LINK_EXPIRED");
      const invite = await readLineLinkInvite(tx, second.token);
      expect(invite).toMatchObject({ userId, actorId: ADMIN.id, reason: "ลิงก์ใหม่" });
      expect(invite.verifier.length).toBeGreaterThanOrEqual(43);
      const ttl = second.expiresAt.getTime() - before;
      expect(ttl).toBeGreaterThan(9 * 60 * 1000);
      expect(ttl).toBeLessThanOrEqual(10 * 60 * 1000 + 1000);
      expect(await lineLinked(tx, userId)).toBe(false);
      expect(await tx.session.count({ where: { userId } })).toBe(0);
    });
  });

  it("rejects a non-admin, a blank reason, a missing user, and a user who is already linked", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      await expectCode(issueLineLinkInvite(tx, MAKER, userId, "ช่วยผูก"), "FORBIDDEN");
      await expectCode(issueLineLinkInvite(tx, ADMIN, userId, "  "), "REASON_REQUIRED");
      await expectCode(issueLineLinkInvite(tx, ADMIN, randomUUID(), "ช่วยผูก"), "USER_NOT_FOUND");
      await tx.authAccount.create({ data: { userId, accountId: LINE_USER_ID, providerId: "line" } });
      await expectCode(issueLineLinkInvite(tx, ADMIN, userId, "ช่วยผูก"), "LINE_ALREADY_LINKED");
      expect(await tx.verification.count({ where: { identifier: { startsWith: "line-invite:" } } })).toBe(0);
    });
  });

  it("links the LINE user once, audits the admin, and refuses a second use", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      const issued = await issueLineLinkInvite(tx, ADMIN, userId, "สแกนที่ทำงาน");
      await completeLineLinkInvite(tx, issued.token, LINE_USER_ID);
      const row = await tx.authAccount.findFirstOrThrow({ where: { userId, providerId: "line" } });
      expect(row.accountId).toBe(LINE_USER_ID);
      expect(row.accessToken).toBeNull();
      expect(row.refreshToken).toBeNull();
      expect(row.idToken).toBeNull();
      expect((await tx.user.findUniqueOrThrow({ where: { id: userId } })).image).toBeNull();
      expect(await tx.session.count({ where: { userId } })).toBe(0);
      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      const linked = rows.find((entry) => entry.action === "link_line");
      expect(linked).toMatchObject({
        actorId: ADMIN.id,
        reason: "สแกนที่ทำงาน",
        after: { lineUserId: LINE_USER_ID },
      });
      expect(JSON.stringify(linked)).not.toContain(issued.token);
      await expectCode(completeLineLinkInvite(tx, issued.token, LINE_USER_ID), "LINE_LINK_EXPIRED");
      expect(await tx.authAccount.count({ where: { userId, providerId: "line" } })).toBe(1);
    });
  });

  it("replaces the stored LINE picture on the next sign-in and leaves the staff name alone", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      const issued = await issueLineLinkInvite(tx, ADMIN, userId, "สแกนที่ทำงาน");
      const first = "https://profile.line-scdn.net/first";
      await completeLineLinkInvite(tx, issued.token, LINE_USER_ID, first);
      expect((await tx.user.findUniqueOrThrow({ where: { id: userId } })).image).toBe(first);
      const next = "https://profile.line-scdn.net/next";
      await saveLinePicture(tx, userId, next);
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      expect(user.image).toBe(next);
      expect(user.name).toBe("เจ้าหน้าที่");
      await saveLinePicture(tx, userId, null);
      expect((await tx.user.findUniqueOrThrow({ where: { id: userId } })).image).toBeNull();
    });
  });

  it("keeps the invite when the LINE account belongs to someone else or this user is already linked", async () => {
    await withRollback(async (tx) => {
      const first = await staff(tx);
      const second = await staff(tx);
      await tx.authAccount.create({ data: { userId: first.userId, accountId: LINE_USER_ID, providerId: "line" } });
      const taken = await issueLineLinkInvite(tx, ADMIN, second.userId, "คนละคน");
      await expectCode(completeLineLinkInvite(tx, taken.token, LINE_USER_ID), "LINE_TAKEN");
      expect((await readLineLinkInvite(tx, taken.token)).userId).toBe(second.userId);

      const third = await staff(tx);
      const own = await issueLineLinkInvite(tx, ADMIN, third.userId, "ซ้ำ");
      await tx.authAccount.create({ data: { userId: third.userId, accountId: "U-already", providerId: "line" } });
      await expectCode(completeLineLinkInvite(tx, own.token, "U-new"), "LINE_ALREADY_LINKED");
      expect((await readLineLinkInvite(tx, own.token)).userId).toBe(third.userId);
    });
  });

  it("rejects an expired invite without writing a LINE row", async () => {
    await withRollback(async (tx) => {
      const { userId } = await staff(tx);
      const issued = await issueLineLinkInvite(tx, ADMIN, userId, "หมดอายุ");
      await tx.verification.updateMany({
        where: { identifier: `line-invite:${issued.token}` },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await expectCode(completeLineLinkInvite(tx, issued.token, LINE_USER_ID), "LINE_LINK_EXPIRED");
      expect(await lineLinked(tx, userId)).toBe(false);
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
