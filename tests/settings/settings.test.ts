import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import type { AccountType } from "@/modules/ledger";
import { settings } from "@/modules/settings";
import type { LimitRow } from "@/modules/settings";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };
const MAKER: Actor = { id: randomUUID(), roles: ["maker"] };

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "SettingsError", code });
}

async function newAccount(tx: Tx, type: AccountType = "expense"): Promise<string> {
  const tag = randomUUID().slice(0, 8);
  const key = `CAT_${tag}`;
  await ledger.createAccount(tx, { key, code: `7${tag}`, name: "บัญชีทดสอบ", type }, ADMIN.id);
  return key;
}

const VALID_LIMITS: LimitRow[] = [
  { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
  { minAmount: "5000.01", maxAmount: "20000.00", minTier: 1, requiredApprovals: 1 },
  { minAmount: "20000.01", maxAmount: null, minTier: 2, requiredApprovals: 2 },
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("categories", () => {
  it("createCategory links to a ledger account and is audited", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      const account = await ledger.findAccount(tx, accountKey);
      const { id } = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "ค่าน้ำ", accountKey });

      const rows = await settings.listCategories(tx, { kind: "expense" });
      expect(rows.find((row) => row.id === id)).toMatchObject({
        kind: "expense",
        name: "ค่าน้ำ",
        parentId: null,
        accountId: account?.id,
        active: true,
      });

      const audit = await listAudit(tx, { entityType: "category", entityId: id });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorId: ADMIN.id, action: "create" });
    });
  });

  it("allows two levels and rejects a third (DEPTH_EXCEEDED)", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      const root = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "สาธารณูปโภค", accountKey });
      const child = await settings.createCategory(tx, ADMIN, {
        kind: "expense",
        name: "ค่าไฟ",
        parentId: root.id,
        accountKey,
      });
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "ค่าไฟบ้านพัก", parentId: child.id, accountKey }),
        "DEPTH_EXCEEDED",
      );
    });
  });

  it("rejects an unknown account, unknown parent and a parent of another kind", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", accountKey: `NOPE_${randomUUID()}` }),
        "ACCOUNT_NOT_FOUND",
      );
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", parentId: randomUUID(), accountKey }),
        "CATEGORY_NOT_FOUND",
      );
      const revenueKey = await newAccount(tx, "revenue");
      const income = await settings.createCategory(tx, ADMIN, { kind: "income", name: "บริจาค", accountKey: revenueKey });
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", parentId: income.id, accountKey }),
        "KIND_MISMATCH",
      );
    });
  });

  it("links income to a revenue account and expense to an expense account only", async () => {
    await withRollback(async (tx) => {
      const expenseKey = await newAccount(tx, "expense");
      const revenueKey = await newAccount(tx, "revenue");
      const assetKey = await newAccount(tx, "asset");
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "income", name: "x", accountKey: expenseKey }),
        "ACCOUNT_TYPE_MISMATCH",
      );
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", accountKey: revenueKey }),
        "ACCOUNT_TYPE_MISMATCH",
      );
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", accountKey: assetKey }),
        "ACCOUNT_TYPE_MISMATCH",
      );
      await settings.createCategory(tx, ADMIN, { kind: "income", name: "ถูกประเภท", accountKey: revenueKey });
      expect(await tx.category.count({ where: { name: "x" } })).toBe(0);
    });
  });

  it("rejects a second active category with the same name under the same parent (DUPLICATE_NAME)", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      const root = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "สาธารณูปโภค", accountKey });
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: " สาธารณูปโภค ", accountKey }),
        "DUPLICATE_NAME",
      );
      // ชนิดต่างกันหรือต่างหมวดหลักใช้ชื่อเดียวกันได้
      const revenueKey = await newAccount(tx, "revenue");
      await settings.createCategory(tx, ADMIN, { kind: "income", name: "สาธารณูปโภค", accountKey: revenueKey });
      const other = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "อื่นๆ", accountKey });
      await settings.createCategory(tx, ADMIN, { kind: "expense", name: "ค่าไฟ", parentId: root.id, accountKey });
      await settings.createCategory(tx, ADMIN, { kind: "expense", name: "ค่าไฟ", parentId: other.id, accountKey });
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "ค่าไฟ", parentId: root.id, accountKey }),
        "DUPLICATE_NAME",
      );
    });
  });

  it("a deactivated category does not block reusing its name", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      const first = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "เก่า", accountKey });
      await settings.deactivateCategory(tx, ADMIN, first.id, "เลิกใช้");
      await settings.createCategory(tx, ADMIN, { kind: "expense", name: "เก่า", accountKey });
    });
  });

  it("rejects an inactive account (ACCOUNT_INACTIVE)", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      await ledger.deactivateAccount(tx, accountKey, ADMIN.id, "เลิกใช้");
      await expectCode(
        settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", accountKey }),
        "ACCOUNT_INACTIVE",
      );
      expect(await tx.category.count({ where: { name: "x" } })).toBe(0);
    });
  });

  it("a non system_admin gets FORBIDDEN", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      await expectCode(
        settings.createCategory(tx, MAKER, { kind: "expense", name: "x", accountKey }),
        "FORBIDDEN",
      );
      await expectCode(settings.deactivateCategory(tx, MAKER, randomUUID(), "x"), "FORBIDDEN");
    });
  });

  it("a deactivated category stays listed when activeOnly is false and is hidden when true", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      const { id } = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "เลิกใช้", accountKey });
      await settings.deactivateCategory(tx, ADMIN, id, "ไม่ใช้แล้ว");

      const all = await settings.listCategories(tx, { kind: "expense", activeOnly: false });
      expect(all.find((row) => row.id === id)?.active).toBe(false);
      const activeOnly = await settings.listCategories(tx, { kind: "expense", activeOnly: true });
      expect(activeOnly.find((row) => row.id === id)).toBeUndefined();

      const audit = await listAudit(tx, { entityType: "category", entityId: id });
      expect(audit.map((row) => row.action)).toEqual(["create", "deactivate"]);
      expect(audit[1]?.reason).toBe("ไม่ใช้แล้ว");
    });
  });

  it("deactivateCategory needs a reason and an existing category", async () => {
    await withRollback(async (tx) => {
      const accountKey = await newAccount(tx);
      const { id } = await settings.createCategory(tx, ADMIN, { kind: "expense", name: "x", accountKey });
      await expectCode(settings.deactivateCategory(tx, ADMIN, id, "  "), "REASON_REQUIRED");
      await expectCode(settings.deactivateCategory(tx, ADMIN, randomUUID(), "x"), "CATEGORY_NOT_FOUND");
    });
  });
});

describe("approval limits", () => {
  it("rejects invalid limit tables (LIMITS_INVALID)", async () => {
    const invalid: Record<string, LimitRow[]> = {
      empty: [],
      "non-zero start": [{ minAmount: "1.00", maxAmount: null, minTier: 0, requiredApprovals: 1 }],
      gap: [
        { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
        { minAmount: "5000.02", maxAmount: null, minTier: 1, requiredApprovals: 1 },
      ],
      overlap: [
        { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
        { minAmount: "5000.00", maxAmount: null, minTier: 1, requiredApprovals: 1 },
      ],
      "last row bounded": [{ minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 }],
      "open row in the middle": [
        { minAmount: "0.00", maxAmount: null, minTier: 0, requiredApprovals: 1 },
        { minAmount: "5000.01", maxAmount: null, minTier: 1, requiredApprovals: 1 },
      ],
      "max below min": [
        { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
        { minAmount: "5000.01", maxAmount: "4000.00", minTier: 0, requiredApprovals: 1 },
        { minAmount: "4000.01", maxAmount: null, minTier: 0, requiredApprovals: 1 },
      ],
      "zero approvals": [{ minAmount: "0.00", maxAmount: null, minTier: 0, requiredApprovals: 0 }],
      "fractional tier": [{ minAmount: "0.00", maxAmount: null, minTier: 1.5, requiredApprovals: 1 }],
      "negative tier": [{ minAmount: "0.00", maxAmount: null, minTier: -1, requiredApprovals: 1 }],
      "bad amount": [{ minAmount: "abc", maxAmount: null, minTier: 0, requiredApprovals: 1 }],
    };
    for (const [name, rows] of Object.entries(invalid)) {
      await withRollback(async (tx) => {
        await expect(settings.replaceApprovalLimits(tx, ADMIN, rows, "ทดสอบ"), name).rejects.toMatchObject({
          name: "SettingsError",
          code: "LIMITS_INVALID",
        });
      });
    }
  });

  it("accepts rows in any order and audits the replacement", async () => {
    await withRollback(async (tx) => {
      const { versionId } = await settings.replaceApprovalLimits(tx, ADMIN, [...VALID_LIMITS].reverse(), "ตามมติ");
      const audit = await listAudit(tx, { entityType: "approval_limits", entityId: versionId });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorId: ADMIN.id, action: "replace", reason: "ตามมติ" });
    });
  });

  it("a non system_admin gets FORBIDDEN and a reason is required", async () => {
    await withRollback(async (tx) => {
      await expectCode(settings.replaceApprovalLimits(tx, MAKER, VALID_LIMITS, "x"), "FORBIDDEN");
      await expectCode(settings.replaceApprovalLimits(tx, ADMIN, VALID_LIMITS, " "), "REASON_REQUIRED");
    });
  });

  it("currentApprovalLimits is null when no version exists", async () => {
    // ตารางวงเงินแก้/ลบไม่ได้ จึงจำลองฐานข้อมูลที่ยังไม่เคยตั้งวงเงิน
    const emptyTx = { approvalLimitVersion: { findFirst: async () => null } } as unknown as Tx;
    expect(await settings.currentApprovalLimits(emptyTx)).toBeNull();
  });

  it("currentApprovalLimits returns the latest version with ordered string rows", async () => {
    await withRollback(async (tx) => {
      const before = await settings.currentApprovalLimits(tx);
      const baseVersion = before?.version ?? 0;
      await settings.replaceApprovalLimits(tx, ADMIN, [...VALID_LIMITS].reverse(), "เวอร์ชันแรก");
      const second = await settings.replaceApprovalLimits(
        tx,
        ADMIN,
        [{ minAmount: "0.00", maxAmount: "1000.50", minTier: 0, requiredApprovals: 1 }, { minAmount: "1000.51", maxAmount: null, minTier: 2, requiredApprovals: 2 }],
        "เวอร์ชันสอง",
      );
      const current = await settings.currentApprovalLimits(tx);
      expect(current).toMatchObject({
        versionId: second.versionId,
        version: baseVersion + 2,
        reason: "เวอร์ชันสอง",
        rows: [
          { minAmount: "0.00", maxAmount: "1000.50", minTier: 0, requiredApprovals: 1 },
          { minAmount: "1000.51", maxAmount: null, minTier: 2, requiredApprovals: 2 },
        ],
      });
      expect(current?.createdAt).toBeInstanceOf(Date);
    });
  });

  it("requirementFor picks the row whose range contains the amount", async () => {
    await withRollback(async (tx) => {
      const { versionId } = await settings.replaceApprovalLimits(tx, ADMIN, VALID_LIMITS, "ตามมติ");
      const now = new Date(Date.now() + 1000);
      expect(await settings.requirementFor(tx, "0.00", now)).toEqual({ minTier: 0, requiredApprovals: 1, limitVersionId: versionId });
      expect(await settings.requirementFor(tx, "5000.00", now)).toEqual({ minTier: 0, requiredApprovals: 1, limitVersionId: versionId });
      expect(await settings.requirementFor(tx, "5000.01", now)).toEqual({ minTier: 1, requiredApprovals: 1, limitVersionId: versionId });
      expect(await settings.requirementFor(tx, "20000.00", now)).toEqual({ minTier: 1, requiredApprovals: 1, limitVersionId: versionId });
      expect(await settings.requirementFor(tx, "20000.01", now)).toEqual({ minTier: 2, requiredApprovals: 2, limitVersionId: versionId });
      expect(await settings.requirementFor(tx, "9999999.99", now)).toEqual({ minTier: 2, requiredApprovals: 2, limitVersionId: versionId });
    });
  });

  it("requirementFor uses the version effective at the given time and never edits old versions", async () => {
    await withRollback(async (tx) => {
      const first = await settings.replaceApprovalLimits(tx, ADMIN, VALID_LIMITS, "เวอร์ชันแรก");
      await sleep(10);
      const between = new Date();
      await sleep(10);
      const second = await settings.replaceApprovalLimits(
        tx,
        ADMIN,
        [{ minAmount: "0.00", maxAmount: null, minTier: 3, requiredApprovals: 3 }],
        "เวอร์ชันสอง",
      );
      expect(second.versionId).not.toBe(first.versionId);

      expect(await settings.requirementFor(tx, "10000.00", between)).toEqual({
        minTier: 1,
        requiredApprovals: 1,
        limitVersionId: first.versionId,
      });
      expect(await settings.requirementFor(tx, "10000.00", new Date(Date.now() + 1000))).toEqual({
        minTier: 3,
        requiredApprovals: 3,
        limitVersionId: second.versionId,
      });
      expect(await tx.approvalLimit.count({ where: { versionId: first.versionId } })).toBe(3);
    });
  });

  it("requirementFor fails with NO_LIMITS when nothing was set before that time", async () => {
    await withRollback(async (tx) => {
      await settings.replaceApprovalLimits(tx, ADMIN, VALID_LIMITS, "ตามมติ");
      await expectCode(settings.requirementFor(tx, "100.00", new Date("2000-01-01T00:00:00Z")), "NO_LIMITS");
    });
  });

  it("the database refuses to change or delete limit rows and versions", async () => {
    for (const statement of [
      "UPDATE approval_limits SET min_tier = min_tier",
      "DELETE FROM approval_limits",
      "UPDATE approval_limit_versions SET reason = 'tamper'",
      "DELETE FROM approval_limit_versions",
    ]) {
      await expect(
        withRollback(async (tx) => {
          await settings.replaceApprovalLimits(tx, ADMIN, VALID_LIMITS, "ตามมติ");
          await tx.$executeRawUnsafe(statement);
        }),
        statement,
      ).rejects.toThrow(/immutable/);
    }
    for (const statement of ["TRUNCATE approval_limits", "TRUNCATE approval_limit_versions CASCADE"]) {
      await expect(
        withRollback(async (tx) => {
          await tx.$executeRawUnsafe(statement);
        }),
        statement,
      ).rejects.toThrow(/immutable/);
    }
  });

  it("the database rejects out-of-range values", async () => {
    await expect(
      withRollback(async (tx) => {
        const { versionId } = await settings.replaceApprovalLimits(tx, ADMIN, VALID_LIMITS, "ตามมติ");
        await tx.$executeRawUnsafe(
          `INSERT INTO approval_limits (id, version_id, min_amount, max_amount, min_tier, required_approvals)
           VALUES (gen_random_uuid(), '${versionId}', 0, NULL, 0, 0)`,
        );
      }),
    ).rejects.toThrow();
  });
});