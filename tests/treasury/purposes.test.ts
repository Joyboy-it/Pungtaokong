import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import { fundPurpose } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"]): Actor => ({ id: randomUUID(), roles });
const tag = () => randomUUID().slice(0, 8);

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "TreasuryError", code });
}

describe("treasury purposes", () => {
  it("finance_admin creates and lists purposes; duplicate and blank names are rejected", async () => {
    await withRollback(async (tx) => {
      const finance = actor(["finance_admin"]);
      const name = `ซ่อมศาลา ${tag()}`;
      const { id } = await treasury.createPurpose(tx, finance, { name, description: "เงินบริจาคเพื่อซ่อมศาลา" });
      const row = (await treasury.listPurposes(tx, finance)).find((p) => p.id === id);
      expect(row).toMatchObject({ name, description: "เงินบริจาคเพื่อซ่อมศาลา", active: true, balance: "0.00", committed: "0.00", available: "0.00" });

      await expectCode(treasury.createPurpose(tx, finance, { name: name.toUpperCase() }), "DUPLICATE_NAME");
      await expectCode(treasury.createPurpose(tx, finance, { name: "  " }), "INVALID");
      await expectCode(treasury.createPurpose(tx, actor(["maker"]), { name: `x ${tag()}` }), "FORBIDDEN");

      const audit = await listAudit(tx, { entityType: "purpose", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["create"]);
    });
  });

  it("amounts are null for maker (names only) and set for checker", async () => {
    await withRollback(async (tx) => {
      const finance = actor(["finance_admin"]);
      const { id } = await treasury.createPurpose(tx, finance, { name: `ทุน ${tag()}` });
      await fundPurpose(tx, id, "1000.00");
      const asMaker = (await treasury.listPurposes(tx, actor(["maker"]))).find((p) => p.id === id);
      const asChecker = (await treasury.listPurposes(tx, actor(["checker"]))).find((p) => p.id === id);
      expect(asMaker).toMatchObject({ name: expect.any(String), balance: null, committed: null, available: null });
      expect(asChecker).toMatchObject({ balance: "1000.00", committed: "0.00", available: "1000.00" });
    });
  });

  it("deactivate needs a reason, zero balance and no open commitment", async () => {
    await withRollback(async (tx) => {
      const finance = actor(["finance_admin"]);
      const { id } = await treasury.createPurpose(tx, finance, { name: `ปิด ${tag()}` });
      await expectCode(treasury.deactivatePurpose(tx, finance, id, ""), "REASON_REQUIRED");
      await expectCode(treasury.deactivatePurpose(tx, actor(["maker"]), id, "เลิก"), "FORBIDDEN");

      await fundPurpose(tx, id, "500.00");
      await expectCode(treasury.deactivatePurpose(tx, finance, id, "เลิก"), "NOT_EMPTY");

      const { id: emptyId } = await treasury.createPurpose(tx, finance, { name: `ว่าง ${tag()}` });
      await treasury.deactivatePurpose(tx, finance, emptyId, "เลิก");
      expect((await treasury.listPurposes(tx, finance, { activeOnly: true })).some((p) => p.id === emptyId)).toBe(false);
      await expectCode(treasury.deactivatePurpose(tx, finance, emptyId, "เลิก"), "INACTIVE");
    });
  });
});
